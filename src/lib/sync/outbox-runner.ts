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

/** Errors that mean "stop now and try again later" rather than "this op is bad". */
const isTransient = (e: unknown) => e instanceof NetworkError || (e instanceof ApiError && (e.status === 401 || e.status === 429));

async function step(row: OutboxRow): Promise<'continue' | 'stop'> {
  try {
    await send(row.op);
    await removeOp(row.seq);
    return 'continue';
  } catch (e) {
    if (isTransient(e)) return 'stop';
    // 404 on a patch/rename of something already deleted elsewhere: nothing left to do.
    if (e instanceof ApiError && e.status === 404) {
      await removeOp(row.seq);
      return 'continue';
    }
    await recordFailure(row.seq, e instanceof Error ? e.message : 'Unknown error');
    return 'continue';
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

/** Flush on reconnect and when the app returns to the foreground. Call once at startup; returns a cleanup fn. */
export function startOutboxTriggers(): () => void {
  const net = Network.addNetworkStateListener((s) => {
    if (s.isConnected) void flushOutbox();
  });
  const app = AppState.addEventListener('change', (state) => {
    if (state === 'active') void flushOutbox();
  });
  void flushOutbox();
  return () => {
    net.remove();
    app.remove();
  };
}
