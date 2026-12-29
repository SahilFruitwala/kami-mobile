import * as Network from 'expo-network';
import { create } from 'zustand';

import { API_URL } from '@/lib/api/client';
import { libraryApi } from '@/lib/api/library';
import { allSaved, cleanTags, mergeOutcomes, retryable, runBulkSave, type BulkLink, type BulkOutcome } from '@/lib/bulk-save';
import { getMeta } from '@/lib/db';
import { folderIsQueued } from '@/lib/db/outbox';
import { keepBulkSaved, keepLinksOffline, linksInLibrary } from '@/lib/library-actions';
import { syncNow } from '@/lib/sync/bootstrap';

/**
 * One bulk save at a time, for the whole app. It lives outside the screens so closing the Add screen
 * neither stops it nor loses what happened to each link. After web `bulk-save-store.ts`.
 */
type BulkSaveState = {
  folderId: string | null;
  /** Comma-separated, as typed. */
  tagText: string;
  busy: boolean;
  progress: { done: number; total: number };
  /** What became of each link, until dismissed. Null before a save, or when all went well. */
  outcomes: BulkOutcome[] | null;
};

const EMPTY: BulkSaveState = { folderId: null, tagText: '', busy: false, progress: { done: 0, total: 0 }, outcomes: null };

export const useBulkSaveStore = create<BulkSaveState>()(() => EMPTY);
const { getState, setState } = useBulkSaveStore;

export const setBulkFolder = (folderId: string | null) => setState({ folderId });
export const setBulkTags = (tagText: string) => setState({ tagText });

/** The run in progress; anything older is ignored (signed out). */
let run = 0;

/** Forget everything, e.g. when another account signs in. */
export function clearBulkSave() {
  run += 1;
  setState(EMPTY);
}

/** Close the results. A save still running keeps going. */
export function dismissBulkResults() {
  if (!getState().busy) clearBulkSave();
}

/** Screens showing the save right now; without one, a toast says how it went. */
let watching = 0;
export const isBulkSaveWatched = () => watching > 0;
export function watchBulkSave(): () => void {
  watching += 1;
  return () => {
    watching -= 1;
  };
}

async function isOffline(): Promise<boolean> {
  if (!API_URL) return true;
  const net = await Network.getNetworkStateAsync().catch(() => null);
  return net?.isConnected === false || net?.isInternetReachable === false;
}

/** What a save ended with; null when it never ran or no longer matters. */
type Finished = Promise<BulkOutcome[] | null>;

/** Save these links. */
export function startBulkSave(urls: string[]): Finished {
  return save(urls.map((url) => ({ url })), []);
}

/** Send only the failed links again; what is already saved stays as it is. */
export function retryBulkSave(): Finished {
  const outcomes = getState().outcomes ?? [];
  return save(retryable(outcomes), outcomes);
}

async function save(links: BulkLink[], before: BulkOutcome[]): Finished {
  // Read and set in one go, so a double tap can't start a second run.
  if (getState().busy || links.length === 0) return null;
  const mine = (run += 1);
  const target = { folderId: getState().folderId, tags: cleanTags(getState().tagText.split(',')) };
  let outcomes = before;
  const answered = new Set<string>();
  const record = (chunk: BulkOutcome[]) => {
    for (const { url } of chunk) answered.add(url);
    outcomes = mergeOutcomes(outcomes, chunk);
    setState((s) => ({ progress: { ...s.progress, done: answered.size } }));
  };
  /** The server has an article this device doesn't. */
  let behind = false;
  setState({ busy: true, progress: { done: 0, total: links.length }, outcomes: null });

  try {
    // Checked here too: the server doesn't know links saved offline that are still waiting to sync.
    const here = await linksInLibrary(links.map((l) => l.url));
    // It would refuse a folder it doesn't have yet; the articles are filed right after, once it does.
    const unknownFolder = !!target.folderId && (await folderIsQueued(target.folderId));
    if (run !== mine) return null;
    record([...here].map((url) => ({ url, status: 'already' })));
    await runBulkSave(
      links.filter((l) => !here.has(l.url)),
      unknownFolder ? { ...target, folderId: null } : target,
      {
        send: libraryApi.bulkSave,
        isOffline,
        keep: async (urls) => {
          if (run === mine) await keepLinksOffline(urls, target);
        },
        onChunk: async (chunk, saved) => {
          if (run !== mine) return false;
          behind ||= chunk.some((o) => o.status === 'already');
          // Saved is saved, even if this device can't store it now: the next sync brings it.
          await keepBulkSaved(saved, target).catch(() => (behind = true));
          if (run !== mine) return false;
          record(chunk);
          return true;
        },
      },
    );
  } catch {
    // The device's own storage failed. Nothing is known about the links that are left.
    if (run === mine) {
      const left = links.filter((l) => !answered.has(l.url));
      record(left.map(({ url }) => ({ url, status: 'failed', reason: "KAMI couldn't store this one.", retry: true, unsure: true })));
    }
  }
  if (run !== mine) return null;

  if (behind) void pull();
  if (allSaved(outcomes)) clearBulkSave();
  else setState({ busy: false, outcomes });
  return outcomes;
}

/** An article can be in the library without this device knowing: saved elsewhere, or by a request whose answer got lost. */
async function pull() {
  try {
    const userId = await getMeta('userId');
    if (userId) await syncNow(userId);
  } catch {
    // The next sync brings it.
  }
}
