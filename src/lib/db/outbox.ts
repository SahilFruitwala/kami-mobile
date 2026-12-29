import type { LibraryItemPatch } from '@/lib/api/library';
import { renameArticles, replayOnCollections, withoutArticle } from '@/lib/collection-ops';
import { applyCollectionOp, type Collection, type CollectionOp } from '@/lib/collections';

import { readCollections, writeCollections } from './collections';
import { getDb, notifyDbChange, transaction, type Db } from './index';

export type OutboxOp =
  | { kind: 'item.upsert'; itemId: string }
  | { kind: 'item.patch'; itemId: string; patch: LibraryItemPatch }
  /** `mergedInto`: a duplicate whose tags, notes and highlights went to that article. */
  | { kind: 'item.delete'; itemId: string; mergedInto?: string }
  | { kind: 'folder.add'; id: string; name: string }
  | { kind: 'folder.rename'; id: string; name: string }
  | { kind: 'folder.remove'; id: string }
  | CollectionOp;

export type OutboxRow = { seq: number; op: OutboxOp; attempts: number; lastError: string | null; failed: boolean; createdAt: number };
/** A failed row plus the title of the article, or name of the collection, it touches (null for folder ops or a deleted one). */
export type FailedRow = OutboxRow & { itemTitle: string | null };

type DbRow = { seq: number; kind: string; item_id: string | null; payload_json: string; attempts: number; last_error: string | null; failed: number; created_at: number };

const toRow = (r: DbRow): OutboxRow => ({
  seq: r.seq,
  op: JSON.parse(r.payload_json) as OutboxOp,
  attempts: r.attempts,
  lastError: r.last_error,
  failed: !!r.failed,
  createdAt: r.created_at,
});

const opItemId = (op: OutboxOp): string | null => ('itemId' in op ? op.itemId : null);

/** Merge two patches for the same item: scalars last-write-wins, op lists append (they are designed to merge). */
export function mergePatches(a: LibraryItemPatch, b: LibraryItemPatch): LibraryItemPatch {
  const merged: LibraryItemPatch = { ...a, ...b };
  if (a.tagOps || b.tagOps) merged.tagOps = [...(a.tagOps ?? []), ...(b.tagOps ?? [])];
  if (a.highlightOps || b.highlightOps) merged.highlightOps = [...(a.highlightOps ?? []), ...(b.highlightOps ?? [])];
  return merged;
}

/** One queued write, inside the caller's transaction. */
async function enqueueIn(db: Db, op: OutboxOp) {
  const itemId = opItemId(op);
  if (itemId && op.kind === 'item.delete') {
    const pending = await db.getAllAsync<{ kind: string }>('SELECT kind FROM outbox WHERE item_id = ? AND failed = 0', itemId);
    await db.runAsync('DELETE FROM outbox WHERE item_id = ?', itemId);
    await rewriteCollectionOps(db, (queued) => withoutArticle(queued, itemId));
    // Never reached the server → nothing to delete there.
    if (pending.some((p) => p.kind === 'item.upsert')) return;
  }
  if (itemId && op.kind === 'item.patch') {
    const last = await db.getFirstAsync<DbRow>('SELECT * FROM outbox WHERE item_id = ? AND failed = 0 ORDER BY seq DESC LIMIT 1', itemId);
    if (last?.kind === 'item.patch') {
      const prev = JSON.parse(last.payload_json) as Extract<OutboxOp, { kind: 'item.patch' }>;
      const next: OutboxOp = { kind: 'item.patch', itemId, patch: mergePatches(prev.patch, op.patch) };
      await db.runAsync('UPDATE outbox SET payload_json = ?, attempts = 0, last_error = NULL WHERE seq = ?', JSON.stringify(next), last.seq);
      return;
    }
    // A queued upsert already carries the full current item, so a later patch is redundant.
    if (last?.kind === 'item.upsert') return;
  }
  await db.runAsync('INSERT INTO outbox (kind, item_id, payload_json, created_at) VALUES (?, ?, ?, ?)', op.kind, itemId, JSON.stringify(op), Date.now());
}

/** Queue writes in one transaction. Coalesces patches per item and cancels pending work for a deleted item. */
export async function enqueueAll(ops: readonly OutboxOp[]) {
  if (!ops.length) return;
  await transaction(async (db) => {
    for (const op of ops) await enqueueIn(db, op);
  });
  notifyDbChange(['outbox']);
}

/** Pass every queued collection change through `fn`; null takes it off the queue. */
async function rewriteCollectionOps(db: Db, fn: (op: CollectionOp) => CollectionOp | null) {
  const rows = await db.getAllAsync<DbRow>("SELECT * FROM outbox WHERE kind LIKE 'collection%'");
  for (const r of rows) {
    const op = JSON.parse(r.payload_json) as CollectionOp;
    const next = fn(op);
    if (!next) await db.runAsync('DELETE FROM outbox WHERE seq = ?', r.seq);
    else if (next !== op) await db.runAsync('UPDATE outbox SET payload_json = ? WHERE seq = ?', JSON.stringify(next), r.seq);
  }
}

/** The server knows this article by another id: queued writes follow it, inside the caller's transaction. */
export async function renameQueuedArticle(db: Db, from: string, to: string) {
  await db.runAsync("UPDATE outbox SET item_id = ?, payload_json = json_set(payload_json, '$.itemId', ?) WHERE item_id = ?", to, to, from);
  await rewriteCollectionOps(db, (op) => renameArticles(op, (id) => (id === from ? to : id)));
}

/* ---------- collections ---------- */

/** Change collections here and queue the same change for the server, together. */
export async function changeCollections(op: CollectionOp) {
  await transaction(async (db) => {
    await writeCollections(db, applyCollectionOp(await readCollections(db), op));
    await enqueueIn(db, op);
  });
  notifyDbChange(['collections', 'outbox']);
}

/** The server's collections, with every change it hasn't confirmed on top (also those parked in Sync issues). */
async function storeServerCollections(db: Db, collections: Collection[]) {
  const rows = await db.getAllAsync<DbRow>("SELECT * FROM outbox WHERE kind LIKE 'collection%' OR kind = 'item.delete' ORDER BY seq ASC");
  await writeCollections(db, replayOnCollections(collections, rows.map((r) => toRow(r).op)));
}

let settled = 0;
/** Grows with each collection change the server has answered: a read begun before then may be out of date. */
export const collectionWritesSettled = () => settled;

/** Take the collections of a read begun when `collectionWritesSettled()` was `since`. Skipped when out of date. */
export async function takeServerCollections(collections: Collection[], since: number) {
  await transaction(async (db) => {
    if (settled === since) await storeServerCollections(db, collections);
  });
  notifyDbChange(['collections']);
}

/** A collection change has its answer: off the queue, and show the collections the server now has (if known). */
export async function settleCollectionOp(seq: number, collections: Collection[] | null) {
  await transaction(async (db) => {
    const { changes } = await db.runAsync('DELETE FROM outbox WHERE seq = ?', seq);
    // Already gone: signed out while it was being sent, so the answer is about somebody else's library.
    if (!changes) return;
    settled += 1;
    if (collections) await storeServerCollections(db, collections);
  });
  notifyDbChange(['collections', 'outbox']);
}

/** True when an earlier write this change builds on (saving its article, making its collection) is parked in Sync issues. */
export async function waitsOnFailed(seq: number, op: CollectionOp): Promise<boolean> {
  const db = await getDb();
  const rows = await db.getAllAsync<DbRow>("SELECT * FROM outbox WHERE failed = 1 AND seq < ? AND kind IN ('item.upsert', 'collectionCreate')", seq);
  const articles = op.kind === 'collectionAdd' ? op.articleIds : 'articleId' in op ? [op.articleId] : [];
  return rows.some((r) => {
    const failed = toRow(r).op;
    if (failed.kind === 'collectionCreate') return 'id' in op && op.id === failed.collection.id;
    return failed.kind === 'item.upsert' && articles.includes(failed.itemId);
  });
}

/** True when the write that carries this copy's tags and highlights to `keepId` is parked in Sync issues. */
export async function mergeWaits(seq: number, keepId: string): Promise<boolean> {
  const db = await getDb();
  return !!(await db.getFirstAsync("SELECT seq FROM outbox WHERE failed = 1 AND seq < ? AND item_id = ? AND kind = 'item.patch' LIMIT 1", seq, keepId));
}

/** True while the server doesn't have this folder yet (made here, and still queued or parked). */
export async function folderIsQueued(id: string): Promise<boolean> {
  const db = await getDb();
  return !!(await db.getFirstAsync("SELECT seq FROM outbox WHERE kind = 'folder.add' AND json_extract(payload_json, '$.id') = ? LIMIT 1", id));
}

export const enqueue = (op: OutboxOp) => enqueueAll([op]);

export async function nextPending(): Promise<OutboxRow | null> {
  const db = await getDb();
  const r = await db.getFirstAsync<DbRow>('SELECT * FROM outbox WHERE failed = 0 ORDER BY seq ASC LIMIT 1');
  return r ? toRow(r) : null;
}

export async function removeOp(seq: number) {
  const db = await getDb();
  await db.runAsync('DELETE FROM outbox WHERE seq = ?', seq);
  notifyDbChange(['outbox']);
}

/** Record a failure; after `maxAttempts` the op moves to "sync issues" (failed = 1). */
export async function recordFailure(seq: number, error: string, maxAttempts = 5) {
  const db = await getDb();
  await db.runAsync('UPDATE outbox SET attempts = attempts + 1, last_error = ?, failed = (attempts + 1 >= ?) WHERE seq = ?', error, maxAttempts, seq);
  notifyDbChange(['outbox']);
}

export async function pendingCount(): Promise<number> {
  const db = await getDb();
  return (await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM outbox WHERE failed = 0'))?.n ?? 0;
}

export async function listFailed(): Promise<FailedRow[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<DbRow & { title: string | null }>(
    `SELECT o.*, COALESCE(i.title, c.name) AS title FROM outbox o LEFT JOIN items i ON i.id = o.item_id
       LEFT JOIN collections c ON c.id = json_extract(o.payload_json, '$.id') WHERE o.failed = 1 ORDER BY o.seq ASC`,
  );
  return rows.map((r) => ({ ...toRow(r), itemTitle: r.title }));
}

export async function retryFailed(seq?: number) {
  const db = await getDb();
  if (seq === undefined) await db.runAsync('UPDATE outbox SET failed = 0, attempts = 0, last_error = NULL WHERE failed = 1');
  else await db.runAsync('UPDATE outbox SET failed = 0, attempts = 0, last_error = NULL WHERE seq = ?', seq);
  notifyDbChange(['outbox']);
}

export async function discardFailed(seq?: number) {
  const db = await getDb();
  if (seq === undefined) await db.runAsync('DELETE FROM outbox WHERE failed = 1');
  else await db.runAsync('DELETE FROM outbox WHERE seq = ?', seq);
  notifyDbChange(['outbox']);
}

/** Item ids that still have unsent writes — used so a server refresh never overwrites local edits. */
export async function itemIdsWithPendingWrites(): Promise<Set<string>> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ item_id: string }>('SELECT DISTINCT item_id FROM outbox WHERE item_id IS NOT NULL');
  return new Set(rows.map((r) => r.item_id));
}
