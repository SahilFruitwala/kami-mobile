import { AppState } from 'react-native';
import * as Network from 'expo-network';

import { API_URL, ApiError, NetworkError } from '@/lib/api/client';
import { libraryApi } from '@/lib/api/library';
import { deleteFolderLocal, getItem, remapItemId, upsertFolderLocal, upsertItems } from '@/lib/db/items';
import { nextPending, recordFailure, removeOp, type OutboxOp, type OutboxRow } from '@/lib/db/outbox';

let running = false;
let again = false;

/** Send one queued op. Throws on failure; resolves when the server has applied it (or it no longer matters). */
async function send(op: OutboxOp) {
  switch (op.kind) {
    case 'item.upsert': {
      const item = await getItem(op.itemId);
      if (!item) return; // deleted locally before it was sent
      const saved = await libraryApi.items.upsert(item);
      // The server dedups by URL and may answer with a different id — adopt it everywhere.
      await remapItemId(item.id, saved.id);
      await upsertItems([{ ...saved, pending: false }], { silent: false });
      return;
    }
    case 'item.patch':
      // null = already gone on the server; the local row follows on the next refresh.
      await libraryApi.items.patch(op.itemId, op.patch);
      return;
    case 'item.delete':
      await libraryApi.items.remove(op.itemId).catch((e) => {
        if (!(e instanceof ApiError && e.status === 404)) throw e;
      });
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
    await send(row.op);
    await removeOp(row.seq);
    return 'continue';
  } catch (e) {
    // Rate limited: wait as long as the server asks.
    if (e instanceof ApiError && e.status === 429) {
      retryIn((e.retryAfter ?? 60) * 1000);
      return 'stop';
    }
    // Offline / auth hiccup: the reconnect and foreground triggers bring us back; poll as a fallback.
    if (e instanceof NetworkError || (e instanceof ApiError && e.status === 401)) {
      retryIn(30_000);
      return 'stop';
    }
    // 404 on a patch/rename of something already deleted elsewhere: nothing left to do.
    if (e instanceof ApiError && e.status === 404) {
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
