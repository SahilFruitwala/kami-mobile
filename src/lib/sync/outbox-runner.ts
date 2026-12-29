import { AppState } from 'react-native';
import * as Network from 'expo-network';

import { API_URL, NetworkError, isApiError } from '@/lib/api/client';
import { collectionsApi, type CollectionsResult } from '@/lib/api/collections';
import { isAuthError } from '@/lib/api/errors';
import { libraryApi } from '@/lib/api/library';
import { isCollectionOp } from '@/lib/collection-ops';
import type { CollectionOp } from '@/lib/collections';
import { deleteFolderLocal, getItem, remapItemId, upsertFolderLocal, upsertItems } from '@/lib/db/items';
import { mergeWaits, nextPending, recordFailure, removeOp, settleCollectionOp, waitsOnFailed, type OutboxOp, type OutboxRow } from '@/lib/db/outbox';

let running = false;
let again = false;

/** Send one queued op. Throws on failure; resolves when the server has applied it (or it no longer matters). */
async function send(op: Exclude<OutboxOp, CollectionOp>) {
  switch (op.kind) {
    case 'item.upsert': {
      const item = await getItem(op.itemId);
      if (!item) return; // deleted locally before it was sent
      const saved = await libraryApi.items.upsert(item);
      // The server dedups by URL and may answer with a different id — adopt it everywhere.
      await remapItemId(item.id, saved.id);
      // A link saved offline still needs its text: `retryPendingSaves` fetches it after this.
      await upsertItems([{ ...saved, pending: item.pending && !saved.contentHtml }]);
      return;
    }
    case 'item.patch':
      // null = already gone on the server; the local row follows on the next refresh.
      await libraryApi.items.patch(op.itemId, op.patch);
      return;
    case 'item.delete':
      // A 404 (already gone) is handled like any other by `step`.
      await libraryApi.items.remove(op.itemId);
      return;
    case 'folder.add': {
      const saved = await libraryApi.folders.add({ id: op.id, name: op.name });
      if (saved.id !== op.id) {
        await deleteFolderLocal(op.id);
        await upsertFolderLocal(saved);
      }
      return;
    }
    case 'folder.rename':
      await libraryApi.folders.rename(op.id, op.name);
      return;
    case 'folder.remove':
      await libraryApi.folders.remove(op.id);
      return;
  }
}

function sendCollectionOp(op: CollectionOp): Promise<CollectionsResult> {
  switch (op.kind) {
    case 'collectionCreate':
      return collectionsApi.create(op.collection);
    case 'collectionPatch':
      return collectionsApi.patch(op.id, op.patch);
    case 'collectionDelete':
      return collectionsApi.remove(op.id);
    case 'collectionAdd':
      return collectionsApi.add(op.id, { articleIds: op.articleIds, after: op.after });
    case 'collectionMove':
      return collectionsApi.move(op.id, op.articleId, op.after);
    case 'collectionRemove':
      return collectionsApi.removeArticle(op.id, op.articleId);
    case 'collectionReplace':
      return collectionsApi.replaceArticle(op.from, op.to);
  }
}

/**
 * Send a collection change and take the server's answer, which carries every collection. Refusals that a retry
 * can't change are settled here; anything else is thrown for `step` to handle like any other write.
 */
async function runCollectionOp(seq: number, op: CollectionOp) {
  const park = (reason: string) => recordFailure(seq, reason, 1);
  if (await waitsOnFailed(seq, op)) return park('Waiting for an earlier change in this list. Retry that one first.');
  try {
    await settleCollectionOp(seq, (await sendCollectionOp(op)).collections);
  } catch (e) {
    // Creating can't miss: the server has no collections at all. Keep the change until it does.
    if (isApiError(e, 404) && op.kind === 'collectionCreate') return park('This KAMI server does not have collections yet.');
    // A limit was reached (50 collections, 500 articles).
    if (isApiError(e, 409)) return park(e.message);
    // Changed or deleted somewhere else: drop the change and show the server's version.
    if (!isApiError(e, 404)) throw e;
    const latest = await collectionsApi.list().catch(() => null);
    await settleCollectionOp(seq, latest?.collections ?? null);
  }
}

const MAX_ATTEMPTS = 5;
let retryTimer: ReturnType<typeof setTimeout> | null = null;

/** Try again later (one timer at a time; an earlier flush trigger simply wins). */
function retryIn(ms: number) {
  if (retryTimer) clearTimeout(retryTimer);
  retryTimer = setTimeout(() => {
    retryTimer = null;
    void flushOutbox();
  }, ms);
}

/** 2s, 4s, 8s … capped at 5 minutes. */
export const backoff = (attempts: number) => Math.min(5 * 60_000, 2_000 * 2 ** Math.max(0, attempts - 1));

async function step(row: OutboxRow): Promise<'continue' | 'stop'> {
  try {
    if (isCollectionOp(row.op)) await runCollectionOp(row.seq, row.op);
    else if (row.op.kind === 'item.delete' && row.op.mergedInto && (await mergeWaits(row.seq, row.op.mergedInto))) {
      // Deleting it now would lose what the other copy hasn't received yet.
      await recordFailure(row.seq, 'Waiting for the merged article to save. Retry that one first.', 1);
    } else {
      await send(row.op);
      await removeOp(row.seq);
    }
    return 'continue';
  } catch (e) {
    // Rate limited: wait as long as the server asks.
    if (isApiError(e, 429)) {
      retryIn((e.retryAfter ?? 60) * 1000);
      return 'stop';
    }
    // Offline / auth hiccup: the reconnect and foreground triggers bring us back; poll as a fallback.
    if (e instanceof NetworkError || isAuthError(e)) {
      retryIn(30_000);
      return 'stop';
    }
    // 404: already deleted elsewhere (or never there) — nothing left to do.
    if (isApiError(e, 404)) {
      await removeOp(row.seq);
      return 'continue';
    }
    // Server error or rejected op: count it (5 strikes → Sync issues) and back off before the next try,
    // keeping later writes queued behind it so they still apply in order.
    await recordFailure(row.seq, e instanceof Error ? e.message : 'Unknown error', MAX_ATTEMPTS);
    if (row.attempts + 1 >= MAX_ATTEMPTS) return 'continue'; // parked in Sync issues; move on
    retryIn(backoff(row.attempts + 1));
    return 'stop';
  }
}

/** Replay queued writes in order. Safe to call often; concurrent calls coalesce into one extra pass. */
export async function flushOutbox(): Promise<void> {
  // No backend configured yet: keep everything queued rather than burning retries.
  if (!API_URL) return;
  if (running) {
    again = true;
    return;
  }
  running = true;
  try {
    do {
      again = false;
      const net = await Network.getNetworkStateAsync().catch(() => null);
      if (net && net.isConnected === false) return;
      for (let row = await nextPending(); row; row = await nextPending()) {
        if ((await step(row)) === 'stop') return;
      }
    } while (again);
  } finally {
    running = false;
  }
}

/**
 * Flush on reconnect and when the app returns to the foreground. Call once at startup; returns a cleanup fn.
 * `afterFlush` runs once queued writes are out (e.g. fetching the text of link-only saves).
 */
export function startOutboxTriggers(afterFlush?: () => Promise<void>): () => void {
  const run = () => void flushOutbox().then(() => afterFlush?.()).catch(() => undefined);
  const net = Network.addNetworkStateListener((s) => {
    if (s.isConnected) run();
  });
  const app = AppState.addEventListener('change', (state) => {
    if (state === 'active') run();
  });
  run();
  return () => {
    net.remove();
    app.remove();
  };
}
