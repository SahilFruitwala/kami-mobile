import { randomUUID } from 'expo-crypto';

import { articlesApi } from '@/lib/api/articles';
import { API_URL } from '@/lib/api/client';
import { isAuthError, isTransient } from '@/lib/api/errors';
import { libraryApi, type LibraryItemPatch } from '@/lib/api/library';
import {
  HIGHLIGHT_NOTE_MAX,
  type Article,
  type Highlight,
  type HighlightColorId,
  type HighlightOp,
  type LibraryItem,
  type TagOp,
} from '@/lib/api/types';
import type { BulkTarget } from '@/lib/bulk-save';
import {
  applyServerCopy,
  deleteFolderLocal,
  deleteItemsLocal,
  findItemIdByUrl,
  getItem,
  itemsWithTag,
  patchItemsLocal,
  listFolders,
  pendingItemIds,
  saveText,
  upsertFolderLocal,
  upsertItems,
  type LocalPatch,
} from '@/lib/db/items';
import { enqueue, enqueueAll, itemIdsWithPendingWrites } from '@/lib/db/outbox';
import { capitalize } from '@/lib/format';
import { readWantedImages, wantedWithoutText, wantImageText } from '@/lib/image-text-actions';
import { applyHighlightOps, applyTagOps } from '@/lib/item-ops';
import { LIBRARY_LIMITS, cleanFolderName, cutQuote, hasText, textOf } from '@/lib/library-item';
import { normalizeTag, normalizeUrl } from '@/lib/links';
import { usePrefs } from '@/lib/prefs';
import { prefetchArticleImages } from '@/lib/reader-images';
import { flushOutbox } from '@/lib/sync/outbox-runner';

/**
 * Every library mutation: apply to SQLite immediately (optimistic), queue the server write, then
 * try to flush. Screens call these — never the API directly — so offline just works.
 */

const kick = () => void flushOutbox();

/** Keep a newly saved article's pictures on the device too (Settings → "Save images for offline"). */
export function keepItemImages(item: Pick<LibraryItem, 'contentHtml' | 'url'>) {
  if (usePrefs.getState().prefs.offlineImages) prefetchArticleImages(item.contentHtml, item.url);
}

function articleToItem(a: Article, extras: Partial<LibraryItem> = {}): LibraryItem {
  return {
    id: randomUUID(),
    url: a.url,
    canonicalUrl: a.canonicalUrl || a.url,
    title: a.title,
    author: a.author,
    siteName: a.siteName,
    source: a.source,
    wordCount: a.wordCount,
    readingMinutes: a.readingMinutes,
    excerpt: a.excerpt,
    contentHtml: a.contentHtml,
    heroImage: a.heroImage,
    published: a.published,
    savedAt: Date.now(),
    archived: false,
    tags: [],
    folderId: null,
    highlights: [],
    favorited: false,
    note: '',
    ...extras,
  };
}

/** Keep an article the server already extracted (e.g. built from a feed entry). Returns its local id. */
export async function saveExtracted(article: Article): Promise<string> {
  const existing = await findItemIdByUrl(article.canonicalUrl || article.url);
  if (existing) return existing;
  const item = articleToItem(article);
  await upsertItems([{ ...item, pending: false }]);
  await enqueue({ kind: 'item.upsert', itemId: item.id });
  kick();
  keepItemImages(item);
  return item.id;
}

/** A link we couldn't extract (offline / failed): title from the URL, body filled in later. */
function linkOnlyItem(href: string): LibraryItem {
  const u = new URL(href);
  const site = u.hostname.replace(/^www\./, '');
  let last = u.pathname.split('/').filter(Boolean).pop() ?? site;
  try {
    last = decodeURIComponent(last);
  } catch {
    // Not valid percent-encoding: show it as it is.
  }
  const slug = last.replace(/[-_]+/g, ' ').replace(/\.\w+$/, '');
  return articleToItem(
    {
      url: href, canonicalUrl: href, title: capitalize(slug.trim()) || site, author: '', siteName: site,
      published: null, excerpt: '', contentHtml: '', wordCount: 0, readingMinutes: 1, source: 'blog', heroImage: null,
    },
  );
}

export type SaveResult =
  | { ok: true; id: string; existing: boolean; pending: boolean }
  | { ok: false; error: string };

/** Keep an article the server just stored. Nothing to queue, unless a delete of it is still on its way there. */
async function keepServerSave(saved: LibraryItem) {
  // It may have had only the link: leave the text to be fetched.
  const pending = !hasText(saved.contentHtml);
  const item = pending ? { ...saved, contentHtml: '' } : saved;
  if (await getItem(item.id)) await applyServerCopy(item.id, item);
  else {
    await upsertItems([{ ...item, pending }]);
    if ((await itemIdsWithPendingWrites()).has(item.id)) {
      await enqueue({ kind: 'item.upsert', itemId: item.id });
      kick();
    }
  }
  keepItemImages(item);
}

/**
 * Save a URL. The server fetches and stores it; if it can't, extract only (that has an AI fallback, and older
 * servers know it); if that fails too or we're offline, keep a link-only stub to extract later.
 *
 * `readImages`: also read the text in its images. Unset, the server does so when the page has little text of its
 * own. When it can't be done now, it is done once the article has its text.
 */
export async function saveLink(raw: string, { readImages = false }: { readImages?: boolean } = {}): Promise<SaveResult> {
  const href = normalizeUrl(raw);
  if (!href) return { ok: false, error: 'That does not look like a link.' };
  const alreadyHere = async (id: string, url: string): Promise<SaveResult> => {
    if (readImages) {
      await wantImageText(url);
      await readWantedImages();
    }
    return { ok: true, id, existing: true, pending: false };
  };
  const existing = await findItemIdByUrl(href);
  if (existing) return alreadyHere(existing, href);

  let item: LibraryItem | null = null;
  try {
    const saved = await libraryApi.saveUrl(href, { readImages: readImages || undefined }).catch((e: unknown) => {
      if (isAuthError(e)) throw e;
      return null;
    });
    if (saved?.ok) {
      await keepServerSave(saved.item);
      return { ok: true, id: saved.item.id, existing: saved.existed, pending: false };
    }
    const res = await articlesApi.extract(href);
    if (res.ok) {
      item = articleToItem(res.article);
      const known = await findItemIdByUrl(item.canonicalUrl);
      if (known) return await alreadyHere(known, item.canonicalUrl);
    }
  } catch (e) {
    if (isAuthError(e)) return { ok: false, error: 'Please sign in again.' };
    // network / rate limit / server error → fall back to a stub below
  }
  const pending = item === null;
  item ??= linkOnlyItem(href);
  await upsertItems([{ ...item, pending }]);
  await enqueue({ kind: 'item.upsert', itemId: item.id });
  if (readImages) await wantImageText(item.url);
  void flushOutbox().then(() => (readImages ? readWantedImages() : undefined));
  keepItemImages(item);
  return { ok: true, id: item.id, existing: false, pending };
}

/* ---------- many links at once (see `bulk-save-store.ts`) ---------- */

export const BULK_LIMIT = 50;

/** Which of these links are already in the library on this device. */
export async function linksInLibrary(urls: readonly string[]): Promise<Set<string>> {
  const found = new Set<string>();
  for (const url of urls) if (await findItemIdByUrl(url)) found.add(url);
  return found;
}

/** Keep articles the server has just saved. A folder or tags it didn't put on them are added here and synced. */
export async function keepBulkSaved(items: readonly LibraryItem[], { folderId, tags }: BulkTarget) {
  await upsertItems(items.map((item) => ({ ...item, pending: false })));
  const edits: ItemEdit[] = [];
  for (const item of items) {
    const ops = tags.filter((tag) => !item.tags.includes(tag)).map((tag): TagOp => ({ op: 'add', tag }));
    const patch = folderId && item.folderId !== folderId ? { folderId } : {};
    if (!ops.length && !('folderId' in patch)) continue;
    edits.push({
      id: item.id,
      local: { ...patch, ...(ops.length ? { tags: applyTagOps(item.tags, ops) } : {}) },
      remote: { ...patch, ...(ops.length ? { tagOps: ops } : {}) },
    });
  }
  await commitEdits(edits);
}

/** Offline: keep each link as a link-only article, to sync and fetch later. */
export async function keepLinksOffline(urls: readonly string[], { folderId, tags }: BulkTarget) {
  // One apart, so the list shows them in the order they were pasted.
  const now = Date.now();
  const items = urls.map((url, i) => ({ ...linkOnlyItem(url), folderId, tags, savedAt: now - i }));
  await upsertItems(items.map((item) => ({ ...item, pending: true })));
  // Last one first: the server dates them as they arrive, and the newest leads the list.
  await enqueueAll(items.map((item) => ({ kind: 'item.upsert' as const, itemId: item.id, target: { folderId, tags } })).reverse());
  kick();
}

type ItemEdit = { id: string; local: LocalPatch; remote: LibraryItemPatch };

/** The one write path for item edits: apply locally and queue the server patches, each in one transaction. */
async function commitEdits(edits: readonly ItemEdit[]) {
  if (!edits.length) return;
  await patchItemsLocal(edits.map((e) => ({ id: e.id, patch: e.local })));
  await enqueueAll(edits.map((e) => ({ kind: 'item.patch' as const, itemId: e.id, patch: e.remote })));
  kick();
}

/** The same scalar change on every id (the local and server patch are identical). */
const commitScalar = (ids: readonly string[], patch: Pick<LibraryItemPatch, 'archived' | 'favorited' | 'note' | 'folderId'>) =>
  commitEdits(ids.map((id) => ({ id, local: patch, remote: patch })));

export const setArchived = (ids: string[], archived: boolean) => commitScalar(ids, { archived });

export const setFavorited = (ids: string[], favorited: boolean) => commitScalar(ids, { favorited });

export const setNote = (id: string, note: string) => commitScalar([id], { note: note.slice(0, LIBRARY_LIMITS.note) });

export const setFolder = (id: string, folderId: string | null) => commitScalar([id], { folderId });

export async function removeItems(ids: string[]) {
  // Queued first: while the article is still here, its delete can take note of its address.
  await enqueueAll(ids.map((id) => ({ kind: 'item.delete' as const, itemId: id })));
  await deleteItemsLocal(ids);
  kick();
}

/* ---------- tags ---------- */

/** Apply one tag op to an item's current tags and queue the op (it merges on the server). */
const tagEdit = (item: { id: string; tags: string[] }, op: TagOp): ItemEdit => ({
  id: item.id,
  local: { tags: applyTagOps(item.tags, [op]) },
  remote: { tagOps: [op] },
});

export async function addTag(id: string, raw: string) {
  const tag = normalizeTag(raw);
  const item = await getItem(id);
  if (!tag || !item) return;
  await commitEdits([tagEdit(item, { op: 'add', tag })]);
}

export async function removeTag(id: string, tag: string) {
  const item = await getItem(id);
  if (!item) return;
  await commitEdits([tagEdit(item, { op: 'remove', tag })]);
}

/** Rename a tag on every article that has it (a `rename` op per item, which merges on the server). */
export async function renameTag(from: string, raw: string) {
  const to = normalizeTag(raw);
  if (!to || to === from) return;
  await commitEdits((await itemsWithTag(from)).map((item) => tagEdit(item, { op: 'rename', from, to })));
}

/** Remove a tag from every article. */
export async function deleteTag(tag: string) {
  await commitEdits((await itemsWithTag(tag)).map((item) => tagEdit(item, { op: 'remove', tag })));
}

/* ---------- highlights ---------- */

async function editHighlights(id: string, op: HighlightOp): Promise<boolean> {
  const item = await getItem(id);
  if (!item) return false;
  await commitEdits([{ id, local: { highlights: applyHighlightOps(item.highlights, [op]) }, remote: { highlightOps: [op] } }]);
  return true;
}

export async function addHighlight(id: string, text: string, color: HighlightColorId, note = ''): Promise<Highlight | null> {
  const quote = cutQuote(text.replace(/\s+/g, ' ').trim());
  if (!quote) return null;
  const highlight: Highlight = { id: randomUUID(), text: quote, note: note.slice(0, HIGHLIGHT_NOTE_MAX), createdAt: Date.now(), color };
  return (await editHighlights(id, { op: 'add', highlight })) ? highlight : null;
}

export async function updateHighlight(id: string, highlightId: string, change: { color?: HighlightColorId; note?: string }) {
  await editHighlights(id, { op: 'update', id: highlightId, ...change });
}

export async function removeHighlight(id: string, highlightId: string) {
  await editHighlights(id, { op: 'remove', id: highlightId });
}

/** Undo a removal: put the highlight back with its original id, note and date. */
export async function restoreHighlight(id: string, highlight: Highlight) {
  await editHighlights(id, { op: 'add', highlight });
}

/* ---------- folders ---------- */

export type AddFolderResult = { ok: true; id: string } | { ok: false; error: string };

/** Make a folder, or find the one that already has this name. */
export async function addFolder(rawName: string): Promise<AddFolderResult> {
  const name = cleanFolderName(rawName);
  if (!name) return { ok: false, error: 'Give the folder a name.' };
  const folders = await listFolders();
  const existing = folders.find((f) => f.name.toLowerCase() === name.toLowerCase());
  if (existing) return { ok: true, id: existing.id };
  if (folders.length >= LIBRARY_LIMITS.folders) return { ok: false, error: `You can keep up to ${LIBRARY_LIMITS.folders} folders.` };
  const folder = { id: randomUUID(), name };
  await upsertFolderLocal(folder);
  await enqueue({ kind: 'folder.add', ...folder });
  kick();
  return { ok: true, id: folder.id };
}

export async function renameFolder(id: string, rawName: string) {
  const name = cleanFolderName(rawName);
  if (!name) return;
  await upsertFolderLocal({ id, name });
  await enqueue({ kind: 'folder.rename', id, name });
  kick();
}

export async function removeFolder(id: string) {
  await deleteFolderLocal(id);
  await enqueue({ kind: 'folder.remove', id });
  kick();
}

type BodyResult = { ok: true } | { ok: false; error: string; /** worth trying again later (offline, rate limit, server error) */ retry: boolean };

async function loadBody(id: string): Promise<BodyResult> {
  const item = await getItem(id);
  if (!item) return { ok: false, error: 'This article was deleted.', retry: false };
  /** The reader may edit, delete or (through a sync) rename the article while we wait, so only its text is written. */
  const keep = async (text: Parameters<typeof saveText>[1]): Promise<string | null> => {
    const here = (await saveText(id, text)) ? id : await findItemIdByUrl(item.url);
    if (here && here !== id) await saveText(here, text);
    if (here) keepItemImages({ contentHtml: text.contentHtml, url: item.url });
    return here;
  };
  const deleted: BodyResult = { ok: false, error: 'This article was deleted.', retry: false };
  // The server usually already has the body — sync just doesn't ship it. Only re-extract when it doesn't.
  const stored = await libraryApi.items.get(id).catch(() => null);
  if (stored && hasText(stored.contentHtml)) {
    return (await keep({ ...textOf(stored), heroImage: stored.heroImage ?? item.heroImage })) ? { ok: true } : deleted;
  }
  try {
    const res = await articlesApi.extract(item.url);
    if (!res.ok) return { ok: false, error: res.error, retry: false };
    const a = res.article;
    const here = await keep({ ...textOf(a), title: a.title || item.title, author: a.author || item.author, siteName: a.siteName || item.siteName });
    if (!here) return deleted;
    await enqueue({ kind: 'item.text', itemId: here });
    // Sent before we go on: reading its images needs the text on the server.
    await flushOutbox();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Could not fetch this article.', retry: isTransient(e) };
  }
}

/** Fetch the article body for a link-only save and store it. Returns an error message, or null on success. */
export async function fetchBody(id: string): Promise<string | null> {
  const res = await loadBody(id);
  if (res.ok) void readWantedImages();
  return res.ok ? null : res.error;
}

// Links the server could not extract this session: don't ask again until the next launch.
const unextractable = new Set<string>();
let retrying = false;

/**
 * Fill in link-only saves (made offline, or while extraction failed) once we're back online —
 * not only when the article is opened. A few per pass; stops at the first transient failure.
 */
export async function retryPendingSaves(): Promise<void> {
  if (!API_URL || retrying) return;
  retrying = true;
  try {
    for (const id of new Set([...(await pendingItemIds(10)), ...(await wantedWithoutText())])) {
      if (unextractable.has(id)) continue;
      const res = await loadBody(id);
      if (res.ok) continue;
      if (res.retry) return;
      unextractable.add(id);
    }
    await readWantedImages();
  } finally {
    retrying = false;
  }
}
