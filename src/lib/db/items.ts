import type { Folder, Highlight, LibraryItem, TidyState } from '@/lib/api/types';
import { dropArticle, replaceArticle } from '@/lib/collections';
import { cleanFolderName, editsSinceSave, hasText, isUntouched, textOf, withPatch, type ArticleText } from '@/lib/library-item';
import { DEFAULT_SORT, hasTag, likePattern, matchesQuery, type FolderFilter, type LibrarySort, type LibraryTab } from '@/lib/filter-library';

import { editCollections } from './collections';
import { getDb, notifyDbChange, transaction, type Db, type DbTable } from './index';
import { answeredSince, enqueueIn, itemIdsWithPendingWrites, renameQueuedArticle, renameQueuedFolder, takeOff, type OutboxOp } from './outbox';

type Row = {
  id: string;
  url: string;
  canonical_url: string;
  title: string;
  author: string;
  site_name: string;
  source: 'blog' | 'x';
  word_count: number;
  reading_minutes: number;
  excerpt: string;
  hero_image: string | null;
  published: string | null;
  saved_at: number;
  archived: number;
  favorited: number;
  folder_id: string | null;
  note: string;
  tags_json: string;
  highlights_json: string;
  pending: number;
  tidy_state: TidyState | null;
  has_original: number;
};

/** A list row: everything except the (large) article body, which is in `item_bodies`. */
export type ItemSummary = Omit<LibraryItem, 'contentHtml'> & { pending: boolean };
export type LocalItem = LibraryItem & { pending: boolean };

const SUMMARY_COLUMNS =
  'id, url, canonical_url, title, author, site_name, source, word_count, reading_minutes, excerpt, hero_image, published, saved_at, archived, favorited, folder_id, note, tags_json, highlights_json, pending, tidy_state, has_original';

function parseJson<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function toSummary(r: Row): ItemSummary {
  return {
    id: r.id,
    url: r.url,
    canonicalUrl: r.canonical_url,
    title: r.title,
    author: r.author,
    siteName: r.site_name,
    source: r.source,
    wordCount: r.word_count,
    readingMinutes: r.reading_minutes,
    excerpt: r.excerpt,
    heroImage: r.hero_image,
    published: r.published,
    savedAt: r.saved_at,
    archived: !!r.archived,
    favorited: !!r.favorited,
    folderId: r.folder_id,
    note: r.note,
    tags: parseJson<string[]>(r.tags_json, []),
    highlights: parseJson<Highlight[]>(r.highlights_json, []),
    pending: !!r.pending,
    tidyState: r.tidy_state ?? undefined,
    hasOriginal: !!r.has_original,
  };
}

export type ItemFilter = {
  view: LibraryTab;
  favoritesOnly?: boolean;
  /** Default: all. */
  folder?: FolderFilter;
  tag?: string | null;
  /** Only articles without any tag ("Unsorted"). */
  untagged?: boolean;
  query?: string;
  sort?: LibrarySort;
};

/** What a search looks through, joined as on the web. The article body is not part of it. */
const SEARCH_TEXT = `title || ' ' || author || ' ' || site_name || ' ' || excerpt || ' ' || note
  || ' ' || coalesce((SELECT group_concat(value, ' ') FROM json_each(tags_json)), '')
  || CASE tags_json WHEN '[]' THEN '' ELSE ' ' END
  || coalesce((SELECT group_concat(coalesce(json_extract(value, '$.text'), '') || ' ' || coalesce(json_extract(value, '$.note'), ''), ' ') FROM json_each(highlights_json)), '')`;

// Ties keep the library's own order, newest first.
const ORDER_BY: Record<LibrarySort, string> = {
  newest: 'saved_at DESC, id DESC',
  oldest: 'saved_at ASC, id DESC',
  longest: 'reading_minutes DESC, saved_at DESC, id DESC',
  shortest: 'reading_minutes ASC, saved_at DESC, id DESC',
  // Put in alphabetical order below: SQLite can't sort accented letters.
  title: 'saved_at DESC, id DESC',
};

export async function listItems(filter: ItemFilter): Promise<ItemSummary[]> {
  const db = await getDb();
  const { tag, sort = DEFAULT_SORT, folder = 'all' } = filter;
  const query = filter.query?.trim() ?? '';
  const where = [filter.view === 'archive' ? 'archived = 1' : 'archived = 0'];
  const args: string[] = [];
  if (filter.favoritesOnly) where.push('favorited = 1');
  if (folder === 'none') where.push('folder_id IS NULL');
  else if (folder !== 'all') {
    where.push('folder_id = ?');
    args.push(folder);
  }
  if (filter.untagged) where.push("tags_json = '[]'");
  if (tag) {
    where.push("EXISTS (SELECT 1 FROM json_each(tags_json) WHERE value LIKE ? ESCAPE '\\')");
    args.push(likePattern(tag));
  }
  if (query) {
    where.push(`${SEARCH_TEXT} LIKE ? ESCAPE '\\'`);
    args.push(`%${likePattern(query)}%`);
  }
  const rows = await db.getAllAsync<Row>(
    `SELECT ${SUMMARY_COLUMNS} FROM items WHERE ${where.join(' AND ')} ORDER BY ${ORDER_BY[sort]}`,
    args,
  );
  // The patterns let a few extra rows through when the text has accented letters.
  const items = rows.map(toSummary).filter((i) => (!tag || hasTag(i, tag)) && matchesQuery(i, query));
  return sort === 'title' ? items.sort((a, b) => a.title.localeCompare(b.title)) : items;
}

/** The articles with these ids, wherever they are filed. Ids with no row here are left out. */
export async function listItemsById(ids: readonly string[]): Promise<ItemSummary[]> {
  if (!ids.length) return [];
  const db = await getDb();
  const rows = await db.getAllAsync<Row>(
    `SELECT ${SUMMARY_COLUMNS} FROM items WHERE id IN (SELECT value FROM json_each(?))`,
    JSON.stringify(ids),
  );
  return rows.map(toSummary);
}

/** Every tag in the library with how many articles carry it (case-insensitive, first spelling wins). */
export async function listTags(): Promise<{ tag: string; count: number }[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ tags_json: string }>("SELECT tags_json FROM items WHERE tags_json <> '[]'");
  const counts = new Map<string, { tag: string; count: number }>();
  for (const r of rows) {
    for (const tag of parseJson<string[]>(r.tags_json, [])) {
      const key = tag.toLowerCase();
      const hit = counts.get(key);
      if (hit) hit.count++;
      else counts.set(key, { tag, count: 1 });
    }
  }
  return [...counts.values()].sort((a, b) => a.tag.localeCompare(b.tag));
}

/** Ids and tags of the articles carrying `tag` (case-insensitive). */
export async function itemsWithTag(tag: string): Promise<{ id: string; tags: string[] }[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ id: string; tags_json: string }>('SELECT id, tags_json FROM items WHERE lower(tags_json) LIKE ?', `%${JSON.stringify(tag.toLowerCase())}%`);
  return rows
    .map((r) => ({ id: r.id, tags: parseJson<string[]>(r.tags_json, []) }))
    .filter((r) => r.tags.some((t) => t.toLowerCase() === tag.toLowerCase()));
}

/** Article count per folder id. */
export async function folderCounts(): Promise<Record<string, number>> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ folder_id: string; n: number }>('SELECT folder_id, COUNT(*) AS n FROM items WHERE folder_id IS NOT NULL GROUP BY folder_id');
  return Object.fromEntries(rows.map((r) => [r.folder_id, r.n]));
}

export async function getItem(id: string): Promise<LocalItem | null> {
  const db = await getDb();
  return readItem(db, id);
}

/** `getItem` on a connection in hand, for use inside a transaction. */
async function readItem(db: Db, id: string): Promise<LocalItem | null> {
  const r = await db.getFirstAsync<Row & { html: string | null }>(
    `SELECT ${SUMMARY_COLUMNS}, (SELECT html FROM item_bodies WHERE item_id = items.id) AS html FROM items WHERE id = ?`,
    id,
  );
  return r ? { ...toSummary(r), contentHtml: r.html ?? '' } : null;
}

/** Article count and the bytes their bodies take up locally (approximate; UTF-16 length). */
export async function storageStats(): Promise<{ items: number; bodyChars: number }> {
  const db = await getDb();
  const r = await db.getFirstAsync<{ n: number; chars: number | null }>('SELECT (SELECT COUNT(*) FROM items) AS n, (SELECT SUM(chars) FROM item_bodies) AS chars');
  return { items: r?.n ?? 0, bodyChars: r?.chars ?? 0 };
}

/** Articles with no tags and no folder: what Auto-organize works on (link-only stubs are skipped). */
export async function countUnfiled(): Promise<number> {
  const db = await getDb();
  return (await db.getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM items WHERE tags_json = '[]' AND folder_id IS NULL AND archived = 0"))?.n ?? 0;
}

export async function countItems(): Promise<number> {
  const db = await getDb();
  return (await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM items'))?.n ?? 0;
}

const COLUMNS = SUMMARY_COLUMNS.split(', ');
// A newer copy that doesn't say how its Tidy went keeps what is known.
const incoming = (c: string) => (c === 'tidy_state' ? 'COALESCE(excluded.tidy_state, items.tidy_state)' : `excluded.${c}`);
const UPDATED = COLUMNS.filter((c) => c !== 'id');

/** Takes a JSON array of rows, so a page of articles is one call. Rows that are already the same are not written. */
const UPSERT = `INSERT INTO items (${SUMMARY_COLUMNS})
  SELECT ${COLUMNS.map((_, i) => `json_extract(value, '$[${i}]')`).join(', ')} FROM json_each(?) WHERE true
  ON CONFLICT(id) DO UPDATE SET ${UPDATED.map((c) => `${c} = ${incoming(c)}`).join(', ')}
  WHERE ${UPDATED.map((c) => `items.${c} IS NOT ${incoming(c)}`).join(' OR ')}`;

/** Store an article's text. An empty one never clobbers what is here: library pages come without the text. */
async function writeBody(db: Db, id: string, html: string): Promise<boolean> {
  if (!html) return false;
  const { changes } = await db.runAsync(
    `INSERT INTO item_bodies (item_id, html, chars) VALUES (?, ?, ?)
       ON CONFLICT(item_id) DO UPDATE SET html = excluded.html, chars = excluded.chars WHERE html != excluded.html`,
    id, html, html.length,
  );
  return changes > 0;
}

/** Store articles, inside the caller's transaction. Resolves to what changed, for `notifyDbChange`. */
async function writeItems(db: Db, items: readonly (LibraryItem & { pending?: boolean })[]): Promise<DbTable[]> {
  if (!items.length) return [];
  // In the order of SUMMARY_COLUMNS.
  const rows = items.map((i) => [
    i.id, i.url, i.canonicalUrl, i.title, i.author, i.siteName, i.source, i.wordCount, i.readingMinutes, i.excerpt,
    i.heroImage, i.published, i.savedAt, i.archived ? 1 : 0, i.favorited ? 1 : 0, i.folderId, i.note,
    JSON.stringify(i.tags), JSON.stringify(i.highlights), i.pending ? 1 : 0, i.tidyState ?? null, i.hasOriginal ? 1 : 0,
  ]);
  const { changes } = await db.runAsync(UPSERT, JSON.stringify(rows));
  let bodies = false;
  for (const i of items) bodies = (await writeBody(db, i.id, i.contentHtml)) || bodies;
  return [...(changes ? (['items'] as const) : []), ...(bodies ? (['bodies'] as const) : [])];
}

export async function upsertItems(items: (LibraryItem & { pending?: boolean })[]) {
  if (!items.length) return;
  notifyDbChange(await transaction((db) => writeItems(db, items)));
}

/**
 * Take a page of the server's articles that was asked for when `answersSoFar()` was `since`. Left alone: articles with
 * changes the server doesn't have yet, or only got since. `wanted` says whether the page is still for this account.
 */
export async function takeServerItems(items: readonly LibraryItem[], since: number, wanted: () => boolean) {
  const changed = await transaction(async (db) => {
    if (!wanted()) return [];
    const dirty = await itemIdsWithPendingWrites(db);
    return writeItems(db, items.filter((i) => !dirty.has(i.id) && !answeredSince(since, i.id)).map((i) => ({ ...i, pending: false })));
  });
  // Most syncs bring nothing new; then nothing on screen has to be read again.
  notifyDbChange(changed);
}

export type LocalPatch = Partial<Pick<LibraryItem, 'archived' | 'favorited' | 'note' | 'folderId' | 'tags' | 'highlights' | 'title'>>;

/** Column assignments for one patch (scalar fields + tags/highlights arrays). */
function patchSql(patch: LocalPatch): { sets: string[]; args: (string | number | null)[] } {
  const sets: string[] = [];
  const args: (string | number | null)[] = [];
  const set = (column: string, value: string | number | null) => {
    sets.push(`${column} = ?`);
    args.push(value);
  };
  if (patch.archived !== undefined) set('archived', patch.archived ? 1 : 0);
  if (patch.favorited !== undefined) set('favorited', patch.favorited ? 1 : 0);
  if (patch.note !== undefined) set('note', patch.note);
  if (patch.folderId !== undefined) set('folder_id', patch.folderId);
  if (patch.title !== undefined) set('title', patch.title);
  if (patch.tags !== undefined) set('tags_json', JSON.stringify(patch.tags));
  if (patch.highlights !== undefined) set('highlights_json', JSON.stringify(patch.highlights));
  return { sets, args };
}

/** Apply local edits to many items in one transaction, with a single change notification. */
export async function patchItemsLocal(entries: readonly { id: string; patch: LocalPatch }[]) {
  const work = entries.map((e) => ({ id: e.id, ...patchSql(e.patch) })).filter((e) => e.sets.length);
  if (!work.length) return;
  await transaction(async (db) => {
    for (const w of work) await db.runAsync(`UPDATE items SET ${w.sets.join(', ')} WHERE id = ?`, [...w.args, w.id]);
  });
  notifyDbChange(['items']);
}

/**
 * Take the server's copy of an article's text and Tidy state without touching the user's own
 * edits (tags, note, folder, highlights), which may still be waiting in the outbox.
 */
export async function applyServerCopy(id: string, copy: Pick<LibraryItem, 'contentHtml' | 'wordCount' | 'readingMinutes'> & { tidyState?: TidyState; hasOriginal?: boolean }) {
  await transaction(async (db) => {
    const { changes } = await db.runAsync(
      'UPDATE items SET word_count = ?, reading_minutes = ?, tidy_state = COALESCE(?, tidy_state), has_original = ? WHERE id = ?',
      copy.wordCount, copy.readingMinutes, copy.tidyState ?? null, copy.hasOriginal ? 1 : 0, id,
    );
    if (changes) await writeBody(db, id, copy.contentHtml);
  });
  notifyDbChange(['items', 'bodies']);
}

/** Store an article's text, and nothing of the reader's own. False when the article is no longer here under this id. */
export async function saveText(id: string, t: ArticleText): Promise<boolean> {
  const stored = await transaction(async (db) => {
    const { changes } = await db.runAsync(
      `UPDATE items SET title = ?, author = ?, site_name = ?, excerpt = ?, word_count = ?, reading_minutes = ?,
         hero_image = ?, published = ?, pending = 0 WHERE id = ?`,
      t.title, t.author, t.siteName, t.excerpt, t.wordCount, t.readingMinutes, t.heroImage, t.published, id,
    );
    if (!changes) return false;
    if (t.contentHtml) await writeBody(db, id, t.contentHtml);
    else await db.runAsync('DELETE FROM item_bodies WHERE item_id = ?', id);
    return true;
  });
  notifyDbChange(['items', 'bodies']);
  return stored;
}

/** Synced articles whose text isn't on this device yet, newest first. Bare links (no words) have none to fetch. */
export async function idsMissingText(): Promise<string[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ id: string }>("SELECT id FROM items WHERE pending = 0 AND word_count > 0 AND id NOT IN (SELECT item_id FROM item_bodies) ORDER BY saved_at DESC");
  return rows.map((r) => r.id);
}

/** Store the text of articles that still have none here, with a single change notification. Text that arrived meanwhile stays. */
export async function fillMissingText(copies: readonly LibraryItem[]) {
  if (!copies.length) return;
  const changed = await transaction(async (db) => {
    let items = 0;
    let bodies = 0;
    for (const c of copies) {
      const added = await db.runAsync(
        `INSERT INTO item_bodies (item_id, html, chars) SELECT id, ?, ? FROM items WHERE id = ? AND pending = 0
           ON CONFLICT(item_id) DO NOTHING`,
        c.contentHtml, c.contentHtml.length, c.id,
      );
      if (!added.changes) continue;
      bodies += 1;
      const meta = [c.wordCount, c.readingMinutes, c.tidyState ?? null, c.hasOriginal ? 1 : 0];
      // The library page has usually brought these already: the lists only need another look when it hasn't.
      const row = await db.runAsync(
        `UPDATE items SET word_count = ?, reading_minutes = ?, tidy_state = COALESCE(?, tidy_state), has_original = ?
          WHERE id = ? AND (word_count != ? OR reading_minutes != ? OR tidy_state IS NOT COALESCE(?, tidy_state) OR has_original != ?)`,
        ...meta, c.id, ...meta,
      );
      items += row.changes;
    }
    return [...(items ? (['items'] as const) : []), ...(bodies ? (['bodies'] as const) : [])];
  });
  notifyDbChange(changed);
}

export const patchItemLocal = (id: string, patch: LocalPatch) => patchItemsLocal([{ id, patch }]);

export async function deleteItemsLocal(ids: string[]) {
  if (!ids.length) return;
  await transaction(async (db) => {
    for (const id of ids) {
      await db.runAsync('DELETE FROM items WHERE id = ?', id);
      await db.runAsync('DELETE FROM progress WHERE item_id = ?', id);
    }
    // A deleted article leaves every collection.
    await editCollections(db, (list) => ids.reduce(dropArticle, list));
  });
  notifyDbChange(['items', 'bodies', 'progress', 'collections']);
}

/** The article goes by another id from now on, inside the caller's transaction. A row already there under it stays. */
async function remapItem(db: Db, oldId: string, newId: string) {
  if (oldId === newId) return;
  if (await db.getFirstAsync('SELECT id FROM items WHERE id = ?', newId)) await db.runAsync('DELETE FROM items WHERE id = ?', oldId);
  else await db.runAsync('UPDATE items SET id = ? WHERE id = ?', newId, oldId);
  await db.runAsync('UPDATE OR REPLACE progress SET item_id = ? WHERE item_id = ?', newId, oldId);
  await renameQueuedArticle(db, oldId, newId);
  await editCollections(db, (list) => replaceArticle(list, oldId, newId));
}

/**
 * The server answered a queued save with its article: `saved`, made just now if `isNew`. Take it under its id, put what
 * the reader did here on top, and queue that as an ordinary edit in the save's place. All at once, so an app that is
 * closed at any point either repeats the whole save (the server then finds the article it made) or has it done.
 */
export async function adoptSaved(seq: number, localId: string, saved: LibraryItem, isNew: boolean) {
  await transaction(async (db) => {
    const row = await db.getFirstAsync<{ payload_json: string }>('SELECT payload_json FROM outbox WHERE seq = ?', seq);
    if (!row) return; // signed out while it was being sent
    const { target = null, at } = JSON.parse(row.payload_json) as Extract<OutboxOp, { kind: 'item.upsert' }>;
    await takeOff(db, seq);

    const deletion = await db.getFirstAsync<{ seq: number }>("SELECT seq FROM outbox WHERE item_id = ? AND kind = 'item.delete' AND seq > ?", localId, seq);
    if (deletion) {
      // Deleted here meanwhile. That was about this save, not about an article the account already had.
      if (!isNew && saved.id !== localId && (hasText(saved.contentHtml) || !isUntouched(saved))) await db.runAsync('DELETE FROM outbox WHERE seq = ?', deletion.seq);
      else {
        await db.runAsync("UPDATE outbox SET payload_json = json_remove(payload_json, '$.savedUrl') WHERE seq = ?", deletion.seq);
        await renameQueuedArticle(db, localId, saved.id);
      }
      return;
    }

    const here = await readItem(db, localId);
    if (!here) return;
    await remapItem(db, localId, saved.id);

    // An untouched one may be ours from a save whose answer got lost.
    const edits = editsSinceSave(here, saved, isNew || isUntouched(saved) ? null : target);
    const later = await db.getAllAsync<{ payload_json: string }>("SELECT payload_json FROM outbox WHERE item_id = ? AND kind = 'item.patch' ORDER BY seq", saved.id);
    let next: LocalItem = { ...saved, contentHtml: '', pending: here.pending };
    if (hasText(saved.contentHtml)) next = { ...saved, pending: false };
    else if (hasText(here.contentHtml)) {
      next = { ...next, ...textOf(here), pending: false };
      await enqueueIn(db, { kind: 'item.text', itemId: saved.id });
    }
    if (edits) {
      next = withPatch(next, edits);
      const op: OutboxOp = { kind: 'item.patch', itemId: saved.id, patch: edits, at: edits.archived ? at : undefined };
      await db.runAsync('INSERT INTO outbox (seq, kind, item_id, payload_json, created_at) VALUES (?, ?, ?, ?, ?)', seq, op.kind, saved.id, JSON.stringify(op), Date.now());
    }
    for (const l of later) next = withPatch(next, (JSON.parse(l.payload_json) as Extract<OutboxOp, { kind: 'item.patch' }>).patch);
    await writeItems(db, [next]);
  });
  notifyDbChange(['items', 'bodies', 'progress', 'outbox', 'collections']);
}

/** Link-only saves still waiting for their article text, oldest first. */
export async function pendingItemIds(limit: number): Promise<string[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ id: string }>('SELECT id FROM items WHERE pending = 1 ORDER BY saved_at ASC LIMIT ?', limit);
  return rows.map((r) => r.id);
}

export async function findItemIdByUrl(url: string): Promise<string | null> {
  const db = await getDb();
  const r = await db.getFirstAsync<{ id: string }>('SELECT id FROM items WHERE url = ? OR canonical_url = ? LIMIT 1', url, url);
  return r?.id ?? null;
}

/* ---------- folders ---------- */

export async function listFolders(): Promise<Folder[]> {
  const db = await getDb();
  return db.getAllAsync<Folder>('SELECT id, name FROM folders ORDER BY lower(name)');
}

/** Take the server's folders (see `takeServerItems`), with changes it doesn't have yet on top. */
export async function takeServerFolders(folders: readonly Folder[], since: number, wanted: () => boolean) {
  const read = (db: Db) => db.getAllAsync<Folder>('SELECT id, name FROM folders ORDER BY id');
  const changed = await transaction(async (db) => {
    if (!wanted() || answeredSince(since)) return false;
    const before = await read(db);
    await db.runAsync('DELETE FROM folders');
    for (const f of folders) await db.runAsync('INSERT INTO folders (id, name) VALUES (?, ?)', f.id, f.name);
    const queued = await db.getAllAsync<{ payload_json: string }>("SELECT payload_json FROM outbox WHERE kind LIKE 'folder.%' ORDER BY seq");
    for (const q of queued) {
      const op = JSON.parse(q.payload_json) as OutboxOp;
      if (op.kind === 'folder.add') await db.runAsync('INSERT OR IGNORE INTO folders (id, name) VALUES (?, ?)', op.id, cleanFolderName(op.name));
      else if (op.kind === 'folder.rename') await db.runAsync('UPDATE folders SET name = ? WHERE id = ?', cleanFolderName(op.name), op.id);
      else if (op.kind === 'folder.remove') await db.runAsync('DELETE FROM folders WHERE id = ?', op.id);
    }
    return JSON.stringify(await read(db)) !== JSON.stringify(before);
  });
  if (changed) notifyDbChange(['folders']);
}

/** The server has a queued new folder: as `saved`, which is one it already had when the names match. */
export async function adoptFolder(seq: number, localId: string, saved: Folder) {
  await transaction(async (db) => {
    if (!(await takeOff(db, seq)) || saved.id === localId) return;
    // Deleted here meanwhile: only the delete has to find it.
    const { changes } = await db.runAsync('DELETE FROM folders WHERE id = ?', localId);
    if (changes) await db.runAsync('INSERT OR IGNORE INTO folders (id, name) VALUES (?, ?)', saved.id, saved.name);
    await db.runAsync('UPDATE items SET folder_id = ? WHERE folder_id = ?', saved.id, localId);
    await renameQueuedFolder(db, localId, saved.id);
  });
  notifyDbChange(['folders', 'items', 'outbox']);
}

export async function upsertFolderLocal(f: Folder) {
  const db = await getDb();
  await db.runAsync('INSERT INTO folders (id, name) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name', f.id, f.name);
  notifyDbChange(['folders']);
}

export async function deleteFolderLocal(id: string) {
  await transaction(async (db) => {
    await db.runAsync('DELETE FROM folders WHERE id = ?', id);
    await db.runAsync('UPDATE items SET folder_id = NULL WHERE folder_id = ?', id);
  });
  notifyDbChange(['folders', 'items']);
}

/* ---------- reading progress (local only, like the web) ---------- */

export async function getProgress(itemId: string): Promise<number> {
  const db = await getDb();
  return (await db.getFirstAsync<{ value: number }>('SELECT value FROM progress WHERE item_id = ?', itemId))?.value ?? 0;
}

export async function setProgress(itemId: string, value: number) {
  const db = await getDb();
  await db.runAsync(
    'INSERT INTO progress (item_id, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(item_id) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
    itemId,
    Math.max(0, Math.min(1, value)),
    Date.now(),
  );
}

/* ---------- vault ---------- */

/** One highlight with what the Vault needs of its article. `highlight` is exactly what is stored, so it can be put back. */
export type VaultSlip = {
  item: Pick<LibraryItem, 'id' | 'url' | 'title' | 'author' | 'siteName' | 'savedAt' | 'tags' | 'favorited'>;
  highlight: Highlight;
};

/** Every highlight across the library, by article, newest article first. */
export async function listAllHighlights(): Promise<VaultSlip[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<Pick<Row, 'id' | 'url' | 'title' | 'author' | 'site_name' | 'saved_at' | 'tags_json' | 'favorited' | 'highlights_json'>>(
    "SELECT id, url, title, author, site_name, saved_at, tags_json, favorited, highlights_json FROM items WHERE highlights_json != '[]' ORDER BY saved_at DESC, id DESC",
  );
  return rows.flatMap((r) => {
    const item: VaultSlip['item'] = {
      id: r.id,
      url: r.url,
      title: r.title,
      author: r.author,
      siteName: r.site_name,
      savedAt: r.saved_at,
      tags: parseJson<string[]>(r.tags_json, []),
      favorited: !!r.favorited,
    };
    return parseJson<Highlight[]>(r.highlights_json, []).map((highlight) => ({ item, highlight }));
  });
}
