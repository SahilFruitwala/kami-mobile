import { replaceEqualDeep, useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';

import { useDebounced } from '@/hooks/use-debounced';
import { libraryApi } from '@/lib/api/library';
import type { Folder } from '@/lib/api/types';
import { onDbChange, type DbTable } from '@/lib/db';
import { countUnfiled, folderCounts, getItem, getProgress, listAllHighlights, listFolders, listItems, listTags, storageStats, type ItemFilter, type ItemSummary, type LocalItem } from '@/lib/db/items';
import { listFailed, pendingCount, type FailedRow } from '@/lib/db/outbox';
import { serverReady } from '@/lib/server-ready';
import { lastSyncAt } from '@/lib/sync/bootstrap';

/**
 * Run a local-db query and re-run it whenever one of the `tables` it reads changes.
 * `data` is undefined until the first result. Parts of a new result that equal the last one keep their identity,
 * so only the rows that really changed render again.
 */
export function useDbQuery<T>(
  query: () => Promise<T>,
  deps: readonly unknown[],
  tables: readonly DbTable[],
): { data: T | undefined; error: Error | null } {
  const [data, setData] = useState<T | undefined>(undefined);
  const [error, setError] = useState<Error | null>(null);
  const run = useRef(query);
  useEffect(() => {
    run.current = query;
  });

  useEffect(() => {
    let alive = true;
    let busy = false;
    let again = false;
    // Changes that arrive during a read are covered by one more read after it, however many there were.
    const load = () => {
      if (busy) {
        again = true;
        return;
      }
      busy = true;
      run.current()
        .then(
          (v) => alive && (setData((old) => replaceEqualDeep(old, v) as T), setError(null)),
          (e) => alive && setError(e instanceof Error ? e : new Error(String(e))),
        )
        .finally(() => {
          busy = false;
          if (!again || !alive) return;
          again = false;
          load();
        });
    };
    load();
    const off = onDbChange(load, tables);
    return () => {
      alive = false;
      off();
    };
    // `query` is read through a ref; callers list what it closes over in `deps`. `tables` is a constant per call site.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return { data, error };
}

/** The library list for `filter`. Typing waits for a short pause; clearing the search is immediate. */
export function useItems(filter: ItemFilter) {
  const typed = filter.query?.trim() ?? '';
  const settled = useDebounced(typed, 100);
  const query = typed && settled;
  return useDbQuery<ItemSummary[]>(
    () => listItems({ ...filter, query }),
    [filter.view, filter.favoritesOnly, filter.folder, filter.tag, filter.untagged, filter.sort, query],
    ['items'],
  );
}

export const useItem = (id: string) => useDbQuery<LocalItem | null>(() => getItem(id), [id], ['items', 'bodies']);

export const useFolders = () => useDbQuery<Folder[]>(listFolders, [], ['folders']);

export const useTags = () => useDbQuery(listTags, [], ['items']);

export const useFolderCounts = () => useDbQuery(folderCounts, [], ['items']);

export const usePendingWrites = () => useDbQuery<number>(pendingCount, [], ['outbox']);

/** Failed writes carry the title of the article they touch. */
export const useFailedWrites = () => useDbQuery<FailedRow[]>(listFailed, [], ['outbox', 'items']);

export const useLastSync = () => useDbQuery<number | null>(lastSyncAt, [], ['meta']);

export const useStorageStats = () => useDbQuery(storageStats, [], ['items', 'bodies']);

export const useUnfiledCount = () => useDbQuery(countUnfiled, [], ['items']);

export const useAllHighlights = () => useDbQuery(listAllHighlights, [], ['items']);

/** Saved reading position (0..1) for one item; read once on mount (the reader writes it without notifying). */
export const useSavedProgress = (id: string) => useDbQuery<number>(() => getProgress(id), [id], ['progress']);

/* ---------- server-side (React Query) ---------- */

export const libraryKeys = { total: ['library', 'total'] as const };

/** Article count on the server (the local copy may still be syncing). */
export const useLibraryTotal = () =>
  useQuery({
    queryKey: libraryKeys.total,
    queryFn: async () => (await libraryApi.page({ limit: 1 })).total,
    enabled: serverReady,
  });
