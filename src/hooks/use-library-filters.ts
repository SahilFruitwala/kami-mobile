import { useLocalSearchParams, useNavigation } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';

import { DEFAULT_SORT, type FolderFilter, type LibrarySort, type LibraryTab } from '@/lib/filter-library';

export type LibraryFilters = {
  view: LibraryTab;
  folder: FolderFilter;
  tag: string | null;
  untagged: boolean;
  favoritesOnly: boolean;
  query: string;
  sort: LibrarySort;
};

const NO_FILTERS = { folder: 'all', tag: null, untagged: false, favoritesOnly: false } as const;

/**
 * What the library shows and in which order. Kept while the app is open, like the web keeps it in the
 * page address: a fresh start is the newest-first inbox.
 */
export function useLibraryFilters() {
  const params = useLocalSearchParams<{ folder?: string; tag?: string }>();
  const navigation = useNavigation<{ setParams: (params: { folder: string; tag: string }) => void }>();
  const [filters, setFilters] = useState<LibraryFilters>({ view: 'inbox', query: '', sort: DEFAULT_SORT, ...NO_FILTERS });

  // Opened from Folders & tags with a filter. It is taken out of the route once applied, so the same one works again later.
  const [applied, setApplied] = useState('|');
  const incoming = `${params.folder ?? ''}|${params.tag ?? ''}`;
  if (incoming !== applied) {
    setApplied(incoming);
    if (incoming !== '|') {
      setFilters((f) => ({ ...f, ...NO_FILTERS, view: 'inbox', query: '', folder: params.folder || 'all', tag: params.tag || null }));
    }
  }
  useEffect(() => {
    if (incoming !== '|') navigation.setParams({ folder: '', tag: '' });
  }, [incoming, navigation]);

  const change = useCallback((patch: Partial<LibraryFilters>) => setFilters((f) => ({ ...f, ...patch })), []);
  /** Back to newest first with no filters; the open tab and the typed search stay. */
  const reset = useCallback(() => change({ sort: DEFAULT_SORT, ...NO_FILTERS }), [change]);

  return { filters, change, reset };
}
