import { libraryApi } from '@/lib/api/library';
import { LIBRARY_BOOT_LIMIT, LIBRARY_PAGE_MAX, type LibraryCursor } from '@/lib/api/types';
import { clearAllData, getDb, getMeta, setMeta } from '@/lib/db';
import { countItems, deleteItemsLocal, takeServerFolders, takeServerItems } from '@/lib/db/items';
import { answeredSince, answersSoFar, collectionWritesSettled, itemIdsWithPendingWrites, takeServerCollections } from '@/lib/db/outbox';
import { clearImageCache } from '@/lib/reader-images';
import { downloadMissingText } from '@/lib/sync/offline-text';
import { flushOutbox } from '@/lib/sync/outbox-runner';

/**
 * Pull the signed-in user's library into SQLite.
 *
 * Page 1 (newest 100) lands first so the list can render at once; the rest streams in the background.
 * Rows with unsent local writes, or writes sent while a page was loading, are never overwritten by the server copy. A run is guarded by a
 * sequence number so a late page can't repopulate the db after sign-out or an account switch.
 */

let seq = 0;
let inflight: { userId: string; done: Promise<void> } | null = null;

/** Call on sign-out: invalidates any running pull and wipes local data. */
export async function resetLocalData() {
  seq += 1;
  inflight = null;
  await clearAllData();
  clearImageCache();
}

export function syncLibrary(userId: string): Promise<void> {
  if (inflight?.userId === userId) return inflight.done;
  const mine = { userId, done: run(userId) };
  inflight = mine;
  const clear = () => {
    if (inflight === mine) inflight = null;
  };
  mine.done.then(clear, clear);
  return mine.done;
}

async function run(userId: string) {
  const mine = ++seq;
  const current = () => mine === seq;
  // A different account on this device: drop the previous user's data first.
  const owner = await getMeta('userId');
  if (!current()) return;
  if (owner && owner !== userId) {
    await clearAllData();
    clearImageCache();
    if (!current()) return;
  }
  await setMeta('userId', userId);

  const began = answersSoFar();
  const seen = new Set<string>();
  const localIds = async () => (await (await getDb()).getAllAsync<{ id: string }>('SELECT id FROM items')).map((r) => r.id);
  // Only these can turn out stale: an article saved while the pages load is on none of them.
  const before = new Set(await localIds());
  let cursor: LibraryCursor | null = null;
  let first = true;

  do {
    const since = answersSoFar();
    const settled = collectionWritesSettled();
    const page = await libraryApi.page({ limit: first ? LIBRARY_BOOT_LIMIT : LIBRARY_PAGE_MAX, cursor });
    if (!current()) return;
    if (first) await takeServerFolders(page.folders, since, current);
    first = false;
    // Up Next articles from later pages come along with the first, so the Library can lead with them at once.
    const rows = [...page.library, ...(page.queued ?? [])];
    for (const i of rows) seen.add(i.id);
    await takeServerItems(rows, since, current);
    // After their articles. First page only; an older server never sends them, and what is here stays.
    if (page.collections && current()) await takeServerCollections(page.collections, settled);
    cursor = page.nextCursor;
  } while (cursor);

  // Reconcile deletions made elsewhere: anything we hold that the server no longer lists (and that has no
  // unsent writes — e.g. a save still waiting to upload — or ones sent meanwhile) is gone.
  const dirty = await itemIdsWithPendingWrites();
  const stale = (await localIds()).filter((id) => before.has(id) && !seen.has(id) && !dirty.has(id) && !answeredSince(began, id));
  const any = (await countItems()) > 0;
  if (!current()) return;
  if (stale.length && any) await deleteItemsLocal(stale);
  if (current()) await setMeta('lastSyncAt', String(Date.now()));
}

/** When the last full pull finished (ms), or null if it never has on this device. */
export async function lastSyncAt(): Promise<number | null> {
  const v = await getMeta('lastSyncAt');
  return v ? Number(v) : null;
}

/** In the background: a large library takes a while, and the list is usable without it. */
const fetchText = (userId: string) => void downloadMissingText(userId).catch(() => undefined);

/** Send local edits first so the pull can't clobber them, pull, then send anything the pull unblocked. */
export async function syncNow(userId: string) {
  await flushOutbox();
  await syncLibrary(userId);
  fetchText(userId);
  await flushOutbox();
}

/** Drop every local copy and download the library again. Callers must make sure nothing is waiting to sync. */
export async function redownloadLibrary(userId: string) {
  await resetLocalData();
  await syncLibrary(userId);
  fetchText(userId);
}

/** Delete the whole library on the server, then locally. Unsent local writes are discarded with it. */
export async function deleteLibraryEverywhere(userId: string) {
  await libraryApi.wipe();
  await redownloadLibrary(userId);
}
