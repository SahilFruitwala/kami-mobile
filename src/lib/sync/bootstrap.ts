import { libraryApi } from '@/lib/api/library';
import { LIBRARY_BOOT_LIMIT, type LibraryCursor } from '@/lib/api/types';
import { clearAllData, getDb, getMeta, setMeta } from '@/lib/db';
import { countItems, deleteItemsLocal, listFolders, replaceFolders, upsertItems } from '@/lib/db/items';
import { collectionWritesSettled, itemIdsWithPendingWrites, takeServerCollections } from '@/lib/db/outbox';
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
  const localIds = async () => (await (await getDb()).getAllAsync<{ id: string }>('SELECT id FROM items')).map((r) => r.id);
  // Only these can turn out stale: an article saved while the pages load is on none of them.
  const before = new Set(await localIds());
  let cursor: LibraryCursor | null = null;
  let first = true;

  do {
    const settled = collectionWritesSettled();
    const page = await libraryApi.page({ limit: LIBRARY_BOOT_LIMIT, cursor });
    if (mine !== seq) return;
    if (first) {
      // Folders that were created locally but not yet sent are kept by the outbox replay, not here.
      if (page.folders.length || (await listFolders()).length) await replaceFolders(page.folders);
      first = false;
    }
    const dirty = await itemIdsWithPendingWrites();
    // Up Next articles from later pages come along with the first, so the Library can lead with them at once.
    const rows = [...page.library, ...(page.queued ?? [])];
    for (const i of rows) seen.add(i.id);
    await upsertItems(rows.filter((i) => !dirty.has(i.id)).map((i) => ({ ...i, pending: false })));
    // After their articles. First page only; an older server never sends them, and what is here stays.
    if (page.collections && mine === seq) await takeServerCollections(page.collections, settled);
    cursor = page.nextCursor;
  } while (cursor);

  if (mine !== seq) return;
  // Reconcile deletions made elsewhere: anything we hold that the server no longer lists (and that has no
  // unsent writes — e.g. a save still waiting to upload) is gone.
  const dirty = await itemIdsWithPendingWrites();
  const stale = (await localIds()).filter((id) => before.has(id) && !seen.has(id) && !dirty.has(id));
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
