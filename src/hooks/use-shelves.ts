import type { BookCsvSource, GoodreadsBook } from '@/lib/goodreads';
import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';

import { announceLinks, linkKeys } from '@/hooks/use-reading-links';
import { lookupApi } from '@/lib/api/lookup';
import { shelvesApi, type BookEdit, type BookProgress, type NewShelfItem, type PlaceEdit } from '@/lib/api/shelves';
import type { ItemStatus, ShelfCard, ShelfTab } from '@/lib/api/types';
import type { PlaceTab } from '@/lib/places';
import { isPlaceTab } from '@/lib/shelves';
import { serverReady } from '@/lib/server-ready';

export const shelfKeys = {
  all: ['shelves'] as const,
  counts: () => ['shelves', 'counts'] as const,
  list: (tab: ShelfTab, status: ItemStatus | null, query: string) => ['shelves', 'list', tab, status, query] as const,
  detail: (tab: ShelfTab, id: string) => ['shelves', 'detail', tab, id] as const,
  seasons: (id: string) => ['shelves', 'seasons', id] as const,
  episodes: (id: string, season: number) => ['shelves', 'episodes', id, season] as const,
  pageCount: (id: string) => ['shelves', 'page-count', id] as const,
};

/** Title / link lookups (TMDB, Open Library, link previews). Kept apart from `shelves` so writes don't refetch them. */
export const lookupKeys = {
  search: (tab: ShelfTab, query: string) => ['lookup', 'search', tab, query] as const,
  status: () => ['lookup', 'status'] as const,
  watchProviders: (kind: 'movie' | 'tv', tmdbId: string | null) => ['lookup', 'watch-providers', kind, tmdbId] as const,
};

/** Everything shelf-shaped is cheap to refetch; any write refreshes it all (web `invalidateShelves`). */
export const invalidateShelves = (qc: QueryClient) => qc.invalidateQueries({ queryKey: shelfKeys.all });

const PAGE = 30;
const LOOKUP_STALE = 10 * 60_000;
const EPISODES_STALE = 60 * 60_000;

export const useShelfCounts = () => useQuery({ queryKey: shelfKeys.counts(), queryFn: shelvesApi.counts, enabled: serverReady });

export function useShelfItems(tab: ShelfTab, status: ItemStatus | null, query: string) {
  return useInfiniteQuery({
    queryKey: shelfKeys.list(tab, status, query),
    enabled: serverReady,
    initialPageParam: 0,
    queryFn: ({ pageParam }) => shelvesApi.list(tab, { status: status ?? undefined, query, limit: PAGE, offset: pageParam }),
    getNextPageParam: (last: ShelfCard[], all) => (last.length < PAGE ? undefined : all.length * PAGE),
    // Keep the last results while filtering, but never show one shelf's items on another.
    placeholderData: (prev, prevQuery) => (prevQuery?.queryKey[2] === tab ? prev : undefined),
  });
}

export function useShelfDetail(tab: ShelfTab, id: string) {
  return useQuery({ queryKey: shelfKeys.detail(tab, id), queryFn: () => shelvesApi.get(tab, id), enabled: serverReady && !!id });
}

export function useLookup(tab: ShelfTab, query: string) {
  const q = query.trim();
  return useQuery({
    queryKey: lookupKeys.search(tab, q),
    queryFn: () => (tab === 'book' ? lookupApi.books(q) : lookupApi.tmdb(q, tab === 'tv' ? 'tv' : 'movie')),
    enabled: serverReady && tab !== 'wishlist' && !isPlaceTab(tab) && q.length >= 2,
    staleTime: LOOKUP_STALE,
  });
}

/** Whether this server can search Google Places. A server too old to say can't. */
export function usePlaceSearchAvailable(enabled: boolean) {
  const query = useQuery({
    queryKey: lookupKeys.status(),
    queryFn: lookupApi.status,
    enabled: serverReady && enabled,
    staleTime: 30 * 60_000,
    retry: false,
  });
  return { available: query.data?.places ?? false, checking: query.isLoading };
}

/**
 * Google Places search. A mutation, not a query: each call is billed, so it must never run on its own
 * (retry, refocus, reconnect), and Google's terms don't allow keeping the results once off screen.
 */
export const usePlaceSearch = () => useMutation({ mutationFn: (query: string) => lookupApi.places(query), gcTime: 0 });

export function useWatchProviders(tmdbId: string | null, kind: 'movie' | 'tv') {
  return useQuery({
    queryKey: lookupKeys.watchProviders(kind, tmdbId),
    queryFn: () => lookupApi.watchProviders(tmdbId!, kind),
    enabled: serverReady && !!tmdbId,
    staleTime: 12 * 60 * 60_000,
  });
}

/** Where-to-watch for a whole shelf page, for filtering by streaming service. */
export function useWatchProvidersBatch(kind: 'movie' | 'tv', tmdbIds: string[], enabled: boolean) {
  return useQuery({
    queryKey: ['lookup', 'watch-providers-batch', kind, tmdbIds] as const,
    queryFn: () => lookupApi.watchProvidersBatch(tmdbIds, kind),
    enabled: serverReady && enabled && tmdbIds.length > 0,
    staleTime: 12 * 60 * 60_000,
    placeholderData: keepPreviousData,
  });
}

export function useShowSeasons(id: string) {
  return useQuery({ queryKey: shelfKeys.seasons(id), queryFn: () => shelvesApi.tv.seasons(id), enabled: serverReady, staleTime: EPISODES_STALE });
}

export function useSeasonEpisodes(id: string, season: number | null) {
  return useQuery({
    queryKey: shelfKeys.episodes(id, season ?? -1),
    queryFn: () => shelvesApi.tv.episodes(id, season!),
    enabled: serverReady && season != null,
    staleTime: EPISODES_STALE,
  });
}

/** One-time Open Library lookup for a book with no page count (saved server-side on a hit). */
export function useBookPageCount(id: string, enabled: boolean) {
  const qc = useQueryClient();
  return useQuery({
    queryKey: shelfKeys.pageCount(id),
    queryFn: async () => {
      const res = await shelvesApi.books.fillPageCount(id);
      if (res.pageCount) await invalidateShelves(qc);
      return res;
    },
    enabled: serverReady && enabled,
    staleTime: Infinity,
    retry: false,
  });
}

/** Mark a whole season watched or unwatched. Reads its episode numbers through the cache, then sends them. */
export function useMarkSeason(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ season, watched }: { season: number; watched: boolean }) => {
      const episodes = await qc.fetchQuery({
        queryKey: shelfKeys.episodes(id, season),
        queryFn: () => shelvesApi.tv.episodes(id, season),
        staleTime: EPISODES_STALE,
      });
      return shelvesApi.tv.setSeasonWatched(id, season, episodes.map((e) => e.number), watched);
    },
    onSuccess: (res) => announceLinks(qc, id, res?.links),
    onSettled: () => invalidateShelves(qc),
  });
}

/** Read a product page for the wishlist (title, image, price…); null when nothing usable was found. */
export const useLinkPreview = () => useMutation({ mutationFn: (url: string) => lookupApi.link(url) });

export function useShelfMutations() {
  const qc = useQueryClient();
  const refresh = () => invalidateShelves(qc);

  return {
    add: useMutation({
      mutationFn: ({ tab, ...input }: NewShelfItem & { tab: ShelfTab }) => shelvesApi.add(tab, input),
      onSuccess: refresh,
    }),
    duplicates: useMutation({
      mutationFn: (v: { tab: ShelfTab; title: string; tmdbId?: string }) => shelvesApi.duplicates(v.tab, v.title, v.tmdbId),
    }),
    setStatus: useMutation({
      mutationFn: (v: { tab: ShelfTab; id: string; status: ItemStatus }) => shelvesApi.setStatus(v.tab, v.id, v.status),
      onSuccess: (res, v) => {
        // Finishing something can complete a linked milestone, and a movie can tick a habit.
        if (v.tab !== 'wishlist') announceLinks(qc, v.id, res.links);
        return refresh();
      },
    }),
    remove: useMutation({
      mutationFn: (v: { tab: ShelfTab; id: string }) => shelvesApi.remove(v.tab, v.id),
      onSuccess: () => {
        // Its links went with it, so habits stop listing it.
        void qc.invalidateQueries({ queryKey: linkKeys.all });
        return refresh();
      },
    }),
    showWatched: useMutation({
      mutationFn: (v: { id: string; watched: boolean }) => shelvesApi.tv.setWatched(v.id, v.watched),
      onSuccess: (res, v) => {
        announceLinks(qc, v.id, res?.links);
        return refresh();
      },
    }),
    toggleEpisode: useMutation({
      mutationFn: (v: { id: string; season: number; number: number }) => shelvesApi.tv.toggleEpisode(v.id, v.season, v.number),
      // Tick instantly; the refetch reconciles counts.
      onMutate: (v) =>
        qc.setQueryData(shelfKeys.episodes(v.id, v.season), (old: Awaited<ReturnType<typeof shelvesApi.tv.episodes>> | undefined) =>
          old?.map((e) => (e.number === v.number ? { ...e, watched: !e.watched } : e)),
        ),
      onSuccess: (res, v) => announceLinks(qc, v.id, res.links),
      onSettled: refresh,
    }),
    seasonWatched: useMutation({
      mutationFn: (v: { id: string; season: number; numbers: number[]; watched: boolean }) =>
        shelvesApi.tv.setSeasonWatched(v.id, v.season, v.numbers, v.watched),
      onSuccess: (res, v) => announceLinks(qc, v.id, res?.links),
      onSettled: refresh,
    }),
    bookEdit: useMutation({ mutationFn: (v: { id: string; fields: BookEdit }) => shelvesApi.books.update(v.id, v.fields), onSuccess: refresh }),
    placeEdit: useMutation({
      mutationFn: (v: { tab: PlaceTab; id: string; fields: PlaceEdit }) => shelvesApi.places.update(v.tab, v.id, v.fields),
      onSuccess: refresh,
    }),
    fillOverview: useMutation({ mutationFn: (id: string) => shelvesApi.books.fillOverview(id), onSuccess: refresh }),
    bookProgress: useMutation({
      mutationFn: ({ id, ...progress }: BookProgress & { id: string }) => shelvesApi.books.setProgress(id, progress),
      onSuccess: (res, v) => {
        announceLinks(qc, v.id, res.links);
        return refresh();
      },
    }),
  };
}

/** Bulk-add books parsed from a Goodreads / StoryGraph export. */
export function useImportBooks() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (args: { source: BookCsvSource; books: GoodreadsBook[] }) => shelvesApi.books.importBooks(args.source, args.books),
    onSuccess: () => void invalidateShelves(qc),
  });
}
