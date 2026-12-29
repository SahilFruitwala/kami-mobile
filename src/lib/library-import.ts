import { ApiError, NetworkError, isApiError } from '@/lib/api/client';
import { describeError, isAuthError } from '@/lib/api/errors';
import { libraryApi } from '@/lib/api/library';
import { HIGHLIGHT_NOTE_MAX, type Folder, type Highlight, type LibraryItem } from '@/lib/api/types';
import { restoreCollections } from '@/lib/collection-hooks';
import { getDb } from '@/lib/db';
import { listFolders, upsertFolderLocal, upsertItems } from '@/lib/db/items';
import { MAX_HIGHLIGHTS, MAX_TAGS } from '@/lib/item-ops';
import { parseLibraryJson, parseOPML, type ImportedCollection, type ImportedLink } from '@/lib/library-file';
import { normalizeTag } from '@/lib/links';
import { syncNow } from '@/lib/sync/bootstrap';

/**
 * Importing a KAMI library file or an OPML file. Articles that are already in the library are never
 * touched. Needs a connection: the library is synced first, so "already there" means on the account,
 * not just on this device, and the counts are what the server answered.
 */

export type ImportTotals = {
  added: number;
  /** Already in the library, or in the file twice. */
  skipped: number;
  failed: number;
  notes: string[];
  /** Why the import ended early. Importing the same file again carries on. */
  stopped: string | null;
};

type Progress = (done: number, total: number) => void;

const emptyTotals = (): ImportTotals => ({ added: 0, skipped: 0, failed: 0, notes: [], stopped: null });

/** The next request would meet the same problem: offline, signed out, rate limited or a server that is down. */
const stopsImport = (e: unknown) => e instanceof NetworkError || isAuthError(e) || (e instanceof ApiError && (e.status === 429 || e.status === 503));

/** Read a picked file and import it; OPML is told from JSON as on the web. */
export async function importLibraryFile(name: string, raw: string, userId: string, onProgress?: Progress): Promise<ImportTotals> {
  const text = raw.replace(/^\uFEFF/, '');
  let run: () => Promise<ImportTotals>;
  if (/\.opml$|\.xml$/i.test(name) || text.trimStart().startsWith('<')) {
    const links = parseOPML(text);
    if (!links.length) throw new Error('No feeds found in that OPML file.');
    run = () => importLinks(links, onProgress);
  } else {
    let file: ReturnType<typeof parseLibraryJson>;
    try {
      file = parseLibraryJson(text);
    } catch (e) {
      throw e instanceof SyntaxError ? new Error('Could not read that file.') : e;
    }
    run = () => importSnapshot(file, onProgress);
  }
  await syncNow(userId);
  const totals = await run();
  // What was added is on the account either way; a failed refresh only means it shows up at the next sync.
  if (totals.added) await syncNow(userId).catch(() => undefined);
  return totals;
}

/* ---------- OPML ---------- */

/** Rows per request, as on the web (the server takes up to 2000). */
const LINK_CHUNK = 500;
const URL_MAX = 2000;

/** Links become stubs whose text is fetched when they are opened. The server skips addresses it already has. */
export async function importLinks(links: readonly ImportedLink[], onProgress?: Progress): Promise<ImportTotals> {
  const totals = emptyTotals();
  // One address over the limit would have the server refuse its whole request.
  const rows = links.map((l) => ({ url: l.url.trim(), title: l.title.trim().slice(0, 200) })).filter((l) => l.url.length <= URL_MAX);
  totals.failed = links.length - rows.length;
  for (let i = 0; i < rows.length; i += LINK_CHUNK) {
    const chunk = rows.slice(i, i + LINK_CHUNK);
    try {
      const res = await libraryApi.importLinks(chunk);
      totals.added += res.imported;
      totals.skipped += res.skipped;
      totals.failed += res.errors.length;
      for (const w of res.warnings) if (!totals.notes.includes(w)) totals.notes.push(w);
    } catch (e) {
      // The first request failing means nothing was imported: an ordinary error.
      if (i === 0) throw isApiError(e, 404) ? new Error("This KAMI server can't import links yet. It needs an update.") : e;
      totals.stopped = describeError(e);
      break;
    }
    onProgress?.(Math.min(i + LINK_CHUNK, rows.length), rows.length);
  }
  return totals;
}

/* ---------- library JSON ---------- */

const HIGHLIGHT_TEXT_MAX = 800;
const FOLDER_NAME_MAX = 32;
/** Articles sent at once. Each goes on its own request, as on the web, since it can carry its whole text. */
const PARALLEL = 4;

const text = (v: unknown) => (typeof v === 'string' ? v : '');
const count = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v) : 0);

/** A row from the file with what the server insists on filled in, or null when its address can't be saved. */
export function restorableItem(row: LibraryItem, folderId: string | null, now = Date.now()): LibraryItem | null {
  const url = (row.url || row.id).trim();
  const canonicalUrl = text(row.canonicalUrl).trim() || url;
  if (![url, canonicalUrl].every((u) => /^https?:\/\/[^\s/]/i.test(u) && u.length <= URL_MAX)) return null;
  const savedAt = count(row.savedAt) || now;
  const tags = (Array.isArray(row.tags) ? row.tags : []).map((t) => normalizeTag(text(t))).filter(Boolean);
  const highlights = (Array.isArray(row.highlights) ? row.highlights : []).flatMap((h: Highlight | null, i): Highlight[] => {
    const passage = text(h?.text).slice(0, HIGHLIGHT_TEXT_MAX);
    if (!h || !passage) return [];
    return [
      {
        ...h,
        id: text(h.id) || `${savedAt}-${i}`,
        text: passage,
        note: text(h.note).slice(0, HIGHLIGHT_NOTE_MAX),
        createdAt: count(h.createdAt) || savedAt,
        color: h.color === 'bamboo' || h.color === 'sumi' ? h.color : 'vermilion',
      },
    ];
  });
  return {
    // Dates and anything newer than this app knows about go along as they are.
    ...row,
    id: text(row.id) || url.replace(/#.*$/, ''),
    url,
    canonicalUrl,
    author: text(row.author),
    siteName: text(row.siteName),
    source: row.source === 'x' ? 'x' : 'blog',
    wordCount: count(row.wordCount),
    readingMinutes: Math.max(1, count(row.readingMinutes)),
    excerpt: text(row.excerpt),
    contentHtml: text(row.contentHtml),
    heroImage: text(row.heroImage) || null,
    published: text(row.published) || null,
    savedAt,
    archived: row.archived === true,
    favorited: row.favorited === true,
    note: text(row.note),
    folderId,
    tags: tags.slice(0, MAX_TAGS),
    highlights: highlights.slice(0, MAX_HIGHLIGHTS),
  };
}

/** Folder ids in the file → folder ids on this account: the same folder, one with the same name, or a new one. */
async function matchFolders(incoming: readonly Folder[]): Promise<{ ids: Map<string, string>; refused: number }> {
  const here = await listFolders();
  const ids = new Map<string, string>();
  let refused = 0;
  for (const f of incoming) {
    const name = text(f.name).trim().slice(0, FOLDER_NAME_MAX).trim();
    const match = here.find((x) => x.id === f.id) ?? here.find((x) => x.name.toLowerCase() === name.toLowerCase());
    if (match) {
      ids.set(f.id, match.id);
      continue;
    }
    if (!name) continue;
    try {
      const saved = await libraryApi.folders.add({ id: f.id, name });
      await upsertFolderLocal(saved);
      here.push(saved);
      ids.set(f.id, saved.id);
    } catch (e) {
      if (stopsImport(e)) throw e;
      refused++; // the account has as many folders as it can hold
    }
  }
  return { ids, refused };
}

/** Restore a KAMI export: articles with their text, tags, folder, highlights, note, favorite, archive and dates. */
export async function importSnapshot(
  file: { library: LibraryItem[]; folders: Folder[]; collections: ImportedCollection[] },
  onProgress?: Progress,
): Promise<ImportTotals> {
  const totals = emptyTotals();
  const db = await getDb();
  const existing = await db.getAllAsync<{ id: string; url: string; canonical_url: string }>('SELECT id, url, canonical_url FROM items');
  // The server would update an article it matches by any of these, so any match is left out.
  const known = new Map<string, string>();
  for (const r of existing) for (const key of [r.id, r.url, r.canonical_url]) known.set(key, r.id);

  const { ids: folderIds, refused } = await matchFolders(file.folders);
  if (refused) totals.notes.push(`${refused} ${refused === 1 ? 'folder' : 'folders'} could not be created, so those articles are unfiled.`);

  /** Article ids in the file → ids here, for the collections. */
  const articleIds = new Map<string, string>();
  const rows: { fileId: string; item: LibraryItem }[] = [];
  const repeats: { fileId: string; of: string }[] = [];
  for (const row of file.library) {
    const item = restorableItem(row, (row.folderId && folderIds.get(row.folderId)) || null);
    if (!item) {
      totals.failed++;
      continue;
    }
    const keys = [item.id, item.url, item.canonicalUrl];
    const match = keys.map((k) => known.get(k)).find(Boolean);
    if (match) {
      totals.skipped++;
      repeats.push({ fileId: row.id, of: match });
      continue;
    }
    for (const key of keys) known.set(key, item.id);
    rows.push({ fileId: row.id, item });
  }

  for (let i = 0; i < rows.length && !totals.stopped; i += PARALLEL) {
    const saved: LibraryItem[] = [];
    await Promise.all(
      rows.slice(i, i + PARALLEL).map(async ({ fileId, item }) => {
        try {
          const res = await libraryApi.items.restore(item);
          saved.push(res);
          articleIds.set(fileId, res.id);
        } catch (e) {
          if (stopsImport(e)) totals.stopped = describeError(e);
          else totals.failed++;
        }
      }),
    );
    // Keeps the text for offline reading; a sync only brings the list.
    await upsertItems(saved.map((item) => ({ ...item, pending: false })));
    totals.added += saved.length;
    onProgress?.(Math.min(i + PARALLEL, rows.length), rows.length);
  }

  for (const { fileId, of } of repeats) articleIds.set(fileId, articleIds.get(of) ?? of);
  if (file.collections.length && !totals.stopped) {
    await restoreCollections(
      file.collections.map((c) => ({ ...c, articleIds: c.articleIds.flatMap((id) => articleIds.get(id) ?? []) })),
    );
  }
  return totals;
}
