import { libraryApi } from '@/lib/api/library';
import { LIBRARY_BOOT_LIMIT, type LibraryCursor } from '@/lib/api/types';
import { clearAllData, getDb, getMeta, setMeta } from '@/lib/db';
import { countItems, deleteItemsLocal, listFolders, replaceFolders, upsertItems } from '@/lib/db/items';
import { itemIdsWithPendingWrites } from '@/lib/db/outbox';
import { clearImageCache } from '@/lib/reader-images';
import { flushOutbox } from '@/lib/sync/outbox-runner';

/**
 * Pull the signed-in user's library into SQLite.
 *
 * Page 1 (newest 100) lands first so the list can render at once; the rest streams in the background.
 * Rows with unsent local writes are never overwritten by the server copy. A run is guarded by a
 * sequence number so a late page can't repopulate the db after sign-out or an account switch.
 */

let seq = 0;
let inflight: Promise<void> | null = null;

/** Call on sign-out: invalidates any running pull and wipes local data. */
export async function resetLocalData() {
  seq += 1;
  await clearAllData();
  clearImageCache();
}

export function syncLibrary(userId: string): Promise<void> {
  inflight ??= run(userId).finally(() => {
    inflight = null;
  });
  return inflight;
}

async function run(userId: string) {
  // A different account on this device: drop the previous user's data first.
  const owner = await getMeta('userId');
  if (owner && owner !== userId) {
    await clearAllData();
    clearImageCache();
  }
  await setMeta('userId', userId);

  const mine = ++seq;
  const seen = new Set<string>();
  let cursor: LibraryCursor | null = null;
  let first = true;

  do {
    const page = await libraryApi.page({ limit: LIBRARY_BOOT_LIMIT, cursor });
    if (mine !== seq) return;
    if (first) {
      // Folders that were created locally but not yet sent are kept by the outbox replay, not here.
      if (page.folders.length || (await listFolders()).length) await replaceFolders(page.folders);
      first = false;
    }
    const dirty = await itemIdsWithPendingWrites();
    const fresh = page.library.filter((i) => !dirty.has(i.id));
    for (const i of page.library) seen.add(i.id);
    await upsertItems(fresh.map((i) => ({ ...i, pending: false })));
    cursor = page.nextCursor;
  } while (cursor);

  if (mine !== seq) return;
  // Reconcile deletions made elsewhere: anything we hold that the server no longer lists (and that has no
  // unsent writes — e.g. a save still waiting to upload) is gone.
  const db = await getDb();
  const dirty = await itemIdsWithPendingWrites();
  const local = await db.getAllAsync<{ id: string }>('SELECT id FROM items');
  const stale = local.map((r) => r.id).filter((id) => !seen.has(id) && !dirty.has(id));
  if (stale.length && (await countItems()) > 0) await deleteItemsLocal(stale);
  await setMeta('lastSyncAt', String(Date.now()));
}

/** When the last full pull finished (ms), or null if it never has on this device. */
export async function lastSyncAt(): Promise<number | null> {
  const v = await getMeta('lastSyncAt');
  return v ? Number(v) : null;
}

/** Send local edits first so the pull can't clobber them, pull, then send anything the pull unblocked. */
export async function syncNow(userId: string) {
  await flushOutbox();
  await syncLibrary(userId);
  await flushOutbox();
}

/** Drop every local copy and download the library again. Callers must make sure nothing is waiting to sync. */
export async function redownloadLibrary(userId: string) {
  await resetLocalData();
  await syncLibrary(userId);
}

/** Delete the whole library on the server, then locally. Unsent local writes are discarded with it. */
export async function deleteLibraryEverywhere(userId: string) {
  await libraryApi.wipe();
  await redownloadLibrary(userId);
}
