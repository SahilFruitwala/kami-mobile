import type { LibraryItemPatch } from '@/lib/api/library';

import { getDb, notifyDbChange } from './index';

export type OutboxOp =
  | { kind: 'item.upsert'; itemId: string }
  | { kind: 'item.patch'; itemId: string; patch: LibraryItemPatch }
  | { kind: 'item.delete'; itemId: string }
  | { kind: 'folder.add'; id: string; name: string }
  | { kind: 'folder.rename'; id: string; name: string }
  | { kind: 'folder.remove'; id: string };

export type OutboxRow = { seq: number; op: OutboxOp; attempts: number; lastError: string | null; failed: boolean; createdAt: number };
/** A failed row plus the title of the article it touches (null for folder ops or a deleted article). */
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

type Db = Awaited<ReturnType<typeof getDb>>;

/** One queued write, inside the caller's transaction. */
async function enqueueIn(db: Db, op: OutboxOp) {
  const itemId = opItemId(op);
  if (itemId && op.kind === 'item.delete') {
    const pending = await db.getAllAsync<{ kind: string }>('SELECT kind FROM outbox WHERE item_id = ? AND failed = 0', itemId);
    await db.runAsync('DELETE FROM outbox WHERE item_id = ?', itemId);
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
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    for (const op of ops) await enqueueIn(db, op);
  });
  notifyDbChange(['outbox']);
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
    'SELECT o.*, i.title FROM outbox o LEFT JOIN items i ON i.id = o.item_id WHERE o.failed = 1 ORDER BY o.seq ASC',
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
