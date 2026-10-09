import { randomUUID } from 'expo-crypto';

import { articlesApi } from '@/lib/api/articles';
import { API_URL, ApiError, NetworkError } from '@/lib/api/client';
import { libraryApi } from '@/lib/api/library';
import { HIGHLIGHT_NOTE_MAX, type Article, type Highlight, type HighlightColorId, type LibraryItem } from '@/lib/api/types';
import {
  deleteFolderLocal,
  deleteItemsLocal,
  findItemIdByUrl,
  getItem,
  itemsWithTag,
  patchItemLocal,
  pendingItemIds,
  upsertFolderLocal,
  upsertItems,
} from '@/lib/db/items';
import { enqueue } from '@/lib/db/outbox';
import { applyHighlightOps, applyTagOps } from '@/lib/item-ops';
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
function keepImages(item: Pick<LibraryItem, 'contentHtml' | 'url'>) {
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
  keepImages(item);
  return item.id;
}

/** A link we couldn't extract (offline / failed): title from the URL, body filled in later. */
function linkOnlyItem(href: string): LibraryItem {
  const u = new URL(href);
  const site = u.hostname.replace(/^www\./, '');
  const slug = decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() ?? site).replace(/[-_]+/g, ' ').replace(/\.\w+$/, '');
  return articleToItem(
    {
      url: href, canonicalUrl: href, title: slug.charAt(0).toUpperCase() + slug.slice(1), author: '', siteName: site,
      published: null, excerpt: '', contentHtml: '', wordCount: 0, readingMinutes: 0, source: 'blog', heroImage: null,
    },
  );
}

export type SaveResult =
  | { ok: true; id: string; existing: boolean; pending: boolean }
  | { ok: false; error: string };

/** Save a URL: extract on the server; if that fails or we're offline, keep a link-only stub to extract later. */
export async function saveLink(raw: string): Promise<SaveResult> {
  const href = normalizeUrl(raw);
  if (!href) return { ok: false, error: 'That does not look like a link.' };
  const existing = await findItemIdByUrl(href);
  if (existing) return { ok: true, id: existing, existing: true, pending: false };

  let item: LibraryItem | null = null;
  try {
    const res = await articlesApi.extract(href);
    if (res.ok) item = articleToItem(res.article);
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) return { ok: false, error: 'Please sign in again.' };
    // network / rate limit / server error → fall back to a stub below
  }
  const pending = item === null;
  item ??= linkOnlyItem(href);
  await upsertItems([{ ...item, pending }]);
  await enqueue({ kind: 'item.upsert', itemId: item.id });
  kick();
  keepImages(item);
  return { ok: true, id: item.id, existing: false, pending };
}

export const BULK_LIMIT = 50;

export type BulkResult = { saved: number; skipped: number; failed: { url: string; error: string }[] };

/**
 * Save many links at once (≤ 50). Online, the server extracts and saves them in one call
 * (`/api/library/bulk`); offline or on a network error each becomes a link-only stub to fetch later.
 */
export async function saveLinks(urls: string[]): Promise<BulkResult> {
  const fresh: string[] = [];
  let skipped = 0;
  for (const url of urls.slice(0, BULK_LIMIT)) {
    if (await findItemIdByUrl(url)) skipped++;
    else fresh.push(url);
  }
  if (!fresh.length) return { saved: 0, skipped, failed: [] };
  try {
    const res = await libraryApi.bulkSave(fresh);
    // Already saved server-side: keep them locally, nothing to queue.
    await upsertItems(res.saved.map((item) => ({ ...item, pending: false })));
    res.saved.forEach(keepImages);
    return { saved: res.saved.length, skipped: skipped + res.skipped.length, failed: res.errors };
  } catch (e) {
    if (e instanceof ApiError && e.status !== 429 && e.status < 500) return { saved: 0, skipped, failed: fresh.map((url) => ({ url, error: e.message })) };
    let saved = 0;
    const failed: BulkResult['failed'] = [];
    for (const url of fresh) {
      const r = await saveLink(url);
      if (r.ok) saved++;
      else failed.push({ url, error: r.error });
    }
    return { saved, skipped, failed };
  }
}

export async function setArchived(ids: string[], archived: boolean) {
  for (const id of ids) {
    await patchItemLocal(id, { archived });
    await enqueue({ kind: 'item.patch', itemId: id, patch: { archived } });
  }
  kick();
}

export async function setFavorited(ids: string[], favorited: boolean) {
  for (const id of ids) {
    await patchItemLocal(id, { favorited });
    await enqueue({ kind: 'item.patch', itemId: id, patch: { favorited } });
  }
  kick();
}

export async function setNote(id: string, note: string) {
  await patchItemLocal(id, { note });
  await enqueue({ kind: 'item.patch', itemId: id, patch: { note } });
  kick();
}

export async function setFolder(id: string, folderId: string | null) {
  await patchItemLocal(id, { folderId });
  await enqueue({ kind: 'item.patch', itemId: id, patch: { folderId } });
  kick();
}

export async function removeItems(ids: string[]) {
  await deleteItemsLocal(ids);
  for (const id of ids) await enqueue({ kind: 'item.delete', itemId: id });
  kick();
}

/* ---------- tags ---------- */

export async function addTag(id: string, raw: string) {
  const tag = normalizeTag(raw);
  const item = await getItem(id);
  if (!tag || !item) return;
  await patchItemLocal(id, { tags: applyTagOps(item.tags, [{ op: 'add', tag }]) });
  await enqueue({ kind: 'item.patch', itemId: id, patch: { tagOps: [{ op: 'add', tag }] } });
  kick();
}

export async function removeTag(id: string, tag: string) {
  const item = await getItem(id);
  if (!item) return;
  await patchItemLocal(id, { tags: applyTagOps(item.tags, [{ op: 'remove', tag }]) });
  await enqueue({ kind: 'item.patch', itemId: id, patch: { tagOps: [{ op: 'remove', tag }] } });
  kick();
}

/** Rename a tag on every article that has it (a `rename` op per item, which merges on the server). */
export async function renameTag(from: string, raw: string) {
  const to = normalizeTag(raw);
  if (!to || to === from) return;
  for (const item of await itemsWithTag(from)) {
    const op = { op: 'rename' as const, from, to };
    await patchItemLocal(item.id, { tags: applyTagOps(item.tags, [op]) });
    await enqueue({ kind: 'item.patch', itemId: item.id, patch: { tagOps: [op] } });
  }
  kick();
}

/** Remove a tag from every article. */
export async function deleteTag(tag: string) {
  for (const item of await itemsWithTag(tag)) {
    const op = { op: 'remove' as const, tag };
    await patchItemLocal(item.id, { tags: applyTagOps(item.tags, [op]) });
    await enqueue({ kind: 'item.patch', itemId: item.id, patch: { tagOps: [op] } });
  }
  kick();
}

/* ---------- highlights ---------- */

export async function addHighlight(id: string, text: string, color: HighlightColorId, note = ''): Promise<Highlight | null> {
  const quote = text.replace(/\s+/g, ' ').trim();
  const item = await getItem(id);
  if (!quote || !item) return null;
  const highlight: Highlight = { id: randomUUID(), text: quote, note: note.slice(0, HIGHLIGHT_NOTE_MAX), createdAt: Date.now(), color };
  await patchItemLocal(id, { highlights: applyHighlightOps(item.highlights, [{ op: 'add', highlight }]) });
  await enqueue({ kind: 'item.patch', itemId: id, patch: { highlightOps: [{ op: 'add', highlight }] } });
  kick();
  return highlight;
}

export async function updateHighlight(id: string, highlightId: string, change: { color?: HighlightColorId; note?: string }) {
  const item = await getItem(id);
  if (!item) return;
  const op = { op: 'update' as const, id: highlightId, ...change };
  await patchItemLocal(id, { highlights: applyHighlightOps(item.highlights, [op]) });
  await enqueue({ kind: 'item.patch', itemId: id, patch: { highlightOps: [op] } });
  kick();
}

export async function removeHighlight(id: string, highlightId: string) {
  const item = await getItem(id);
  if (!item) return;
  const op = { op: 'remove' as const, id: highlightId };
  await patchItemLocal(id, { highlights: applyHighlightOps(item.highlights, [op]) });
  await enqueue({ kind: 'item.patch', itemId: id, patch: { highlightOps: [op] } });
  kick();
}

/** Undo a removal: put the highlight back with its original id, note and date. */
export async function restoreHighlight(id: string, highlight: Highlight) {
  const item = await getItem(id);
  if (!item) return;
  await patchItemLocal(id, { highlights: applyHighlightOps(item.highlights, [{ op: 'add', highlight }]) });
  await enqueue({ kind: 'item.patch', itemId: id, patch: { highlightOps: [{ op: 'add', highlight }] } });
  kick();
}

/* ---------- folders ---------- */

export async function addFolder(name: string): Promise<string | null> {
  const clean = name.trim().slice(0, 60);
  if (!clean) return null;
  const folder = { id: randomUUID(), name: clean };
  await upsertFolderLocal(folder);
  await enqueue({ kind: 'folder.add', ...folder });
  kick();
  return folder.id;
}

export async function renameFolder(id: string, name: string) {
  const clean = name.trim().slice(0, 60);
  if (!clean) return;
  await upsertFolderLocal({ id, name: clean });
  await enqueue({ kind: 'folder.rename', id, name: clean });
  kick();
}

export async function removeFolder(id: string) {
  await deleteFolderLocal(id);
  await enqueue({ kind: 'folder.remove', id });
  kick();
}

type BodyResult = { ok: true } | { ok: false; error: string; /** worth trying again later (offline, rate limit, server error) */ retry: boolean };

const transient = (e: unknown) => e instanceof NetworkError || (e instanceof ApiError && (e.status === 429 || e.status >= 500));

async function loadBody(id: string): Promise<BodyResult> {
  const item = await getItem(id);
  if (!item) return { ok: false, error: 'This article was deleted.', retry: false };
  // The server usually already has the body — sync just doesn't ship it. Only re-extract when it doesn't.
  const stored = await libraryApi.items.get(id).catch(() => null);
  if (stored?.contentHtml) {
    await upsertItems([
      {
        ...item,
        contentHtml: stored.contentHtml,
        wordCount: stored.wordCount,
        readingMinutes: stored.readingMinutes,
        heroImage: stored.heroImage ?? item.heroImage,
        pending: false,
      },
    ]);
    keepImages({ contentHtml: stored.contentHtml, url: item.url });
    return { ok: true };
  }
  try {
    const res = await articlesApi.extract(item.url);
    if (!res.ok) return { ok: false, error: res.error, retry: false };
    const a = res.article;
    await upsertItems([
      {
        ...item,
        title: a.title || item.title,
        author: a.author || item.author,
        siteName: a.siteName || item.siteName,
        excerpt: a.excerpt,
        contentHtml: a.contentHtml,
        wordCount: a.wordCount,
        readingMinutes: a.readingMinutes,
        heroImage: a.heroImage,
        published: a.published,
        canonicalUrl: a.canonicalUrl || item.canonicalUrl,
        pending: false,
      },
    ]);
    await enqueue({ kind: 'item.upsert', itemId: id });
    kick();
    keepImages({ contentHtml: a.contentHtml, url: item.url });
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Could not fetch this article.', retry: transient(e) };
  }
}

/** Fetch the article body for a link-only save and store it. Returns an error message, or null on success. */
export async function fetchBody(id: string): Promise<string | null> {
  const res = await loadBody(id);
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
    for (const id of await pendingItemIds(10)) {
      if (unextractable.has(id)) continue;
      const res = await loadBody(id);
      if (res.ok) continue;
      if (res.retry) return;
      unextractable.add(id);
    }
  } finally {
    retrying = false;
  }
}
