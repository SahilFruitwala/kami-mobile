import { useEffect, useRef, useState } from 'react';

import type { Folder } from '@/lib/api/types';
import { onDbChange } from '@/lib/db';
import { folderCounts, getItem, getProgress, libraryStats, untouchedCount, listFolders, listItems, listTags, storageStats, type ItemFilter, type ItemSummary, type LocalItem } from '@/lib/db/items';
import { listFailed, pendingCount, type FailedRow } from '@/lib/db/outbox';
import { lastSyncAt } from '@/lib/sync/bootstrap';

/** Run a local-db query and re-run it whenever local data changes. `data` is undefined until the first result. */
export function useDbQuery<T>(query: () => Promise<T>, deps: readonly unknown[]): { data: T | undefined; error: Error | null } {
  const [data, setData] = useState<T | undefined>(undefined);
  const [error, setError] = useState<Error | null>(null);
  const run = useRef(query);
  useEffect(() => {
    run.current = query;
  });

  useEffect(() => {
    let alive = true;
    let ticket = 0;
    const load = () => {
      const mine = ++ticket;
      run.current().then(
        (v) => alive && mine === ticket && (setData(v), setError(null)),
        (e) => alive && mine === ticket && setError(e instanceof Error ? e : new Error(String(e))),
      );
    };
    load();
    const off = onDbChange(load);
    return () => {
      alive = false;
      off();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return { data, error };
}

export const useItems = (filter: ItemFilter) =>
  useDbQuery<ItemSummary[]>(() => listItems(filter), [filter.view, filter.favorited, filter.folderId, filter.tag, filter.query]);

export const useItem = (id: string) => useDbQuery<LocalItem | null>(() => getItem(id), [id]);

export const useFolders = () => useDbQuery<Folder[]>(listFolders, []);

export const useTags = () => useDbQuery(listTags, []);

export const useUntouchedCount = () => useDbQuery(untouchedCount, []);

export const useLibraryStats = () => useDbQuery(libraryStats, []);

export const useFolderCounts = () => useDbQuery(folderCounts, []);

export const usePendingWrites = () => useDbQuery<number>(pendingCount, []);

export const useFailedWrites = () => useDbQuery<FailedRow[]>(listFailed, []);

export const useLastSync = () => useDbQuery<number | null>(lastSyncAt, []);

export const useStorageStats = () => useDbQuery(storageStats, []);

/** Saved reading position (0..1) for one item; read once on mount (writes happen from the reader). */
export const useSavedProgress = (id: string) => useDbQuery<number>(() => getProgress(id), [id]);
