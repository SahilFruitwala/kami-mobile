import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';

import { announceLinks, linkKeys } from '@/hooks/use-reading-links';
import { LIVE, useShowing } from '@/hooks/use-showing';
import { lookupApi } from '@/lib/api/lookup';
import { sharedShelvesApi } from '@/lib/api/shared-shelves';
import { shelvesApi, type BookEdit, type BookProgress, type NewShelfItem, type PlaceEdit } from '@/lib/api/shelves';
import type { LinkOutcome } from '@/lib/api/reading-links';
import type { EpisodeRow, ItemStatus, ShelfCard, ShelfTab } from '@/lib/api/types';
import type { PlaceTab } from '@/lib/places';
import { isPlaceTab, loadWholeShelf, withWatched } from '@/lib/shelves';
import { serverReady } from '@/lib/server-ready';
import type { Providers } from '@/lib/watch';

export const shelfKeys = {
  all: ['shelves'] as const,
  counts: () => ['shelves', 'counts'] as const,
  list: (tab: ShelfTab, status: ItemStatus | null, query: string, whole: boolean) => ['shelves', 'list', tab, status, query, whole] as const,
  detail: (tab: ShelfTab, id: string) => ['shelves', 'detail', tab, id] as const,
  seasons: (id: string) => ['shelves', 'seasons', id] as const,
  episodes: (id: string, season: number) => ['shelves', 'episodes', id, season] as const,
  pageCount: (id: string) => ['shelves', 'page-count', id] as const,
  shared: () => ['shelves', 'shared'] as const,
  /** One shared shelf. Its items and activity sit under it, so losing it drops them all. */
  sharedShelf: (id: string) => ['shelves', 'shared-shelf', id] as const,
  sharedItems: (id: string, status: ItemStatus | null, query: string, whole: boolean) =>
    ['shelves', 'shared-shelf', id, 'items', status, query, whole] as const,
  sharedActivity: (id: string, limit: number) => ['shelves', 'shared-shelf', id, 'activity', limit] as const,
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

/**
 * Your own shelf, or with `shelfId` a shared one. Newest first, a page at a time; with `whole`, all of it
 * as one page, for orders the server can't give.
 */
export function useShelfItems(tab: ShelfTab, status: ItemStatus | null, query: string, shelfId?: string, whole = false) {
  const showing = useShowing();
  const queryKey: readonly unknown[] = shelfId ? shelfKeys.sharedItems(shelfId, status, query, whole) : shelfKeys.list(tab, status, query, whole);
  return useInfiniteQuery({
    ...(shelfId ? { ...LIVE, subscribed: showing } : {}),
    queryKey,
    enabled: serverReady,
    initialPageParam: 0,
    queryFn: (ctx) => {
      const fetchPage = (page: { limit: number; offset: number }) => {
        const opts = { status: status ?? undefined, query, ...page };
        return shelfId ? sharedShelvesApi.items(shelfId, opts) : shelvesApi.list(tab, opts);
      };
      return whole ? loadWholeShelf(fetchPage, ctx.signal) : fetchPage({ limit: PAGE, offset: ctx.pageParam });
    },
    getNextPageParam: (last: ShelfCard[], all) => (whole || last.length < PAGE ? undefined : all.length * PAGE),
    // Keep the last results while filtering, but never show one shelf's items on another, or sort only the part that was loaded.
    placeholderData: (prev, prevQuery) => {
      if (!prevQuery || prevQuery.queryKey[1] !== queryKey[1] || prevQuery.queryKey[2] !== queryKey[2]) return undefined;
      const complete = prevQuery.queryKey.at(-1) === true || (prev?.pages.at(-1)?.length ?? 0) < PAGE;
      return whole && !complete ? undefined : prev;
    },
  });
}

export function useShelfDetail(tab: ShelfTab, id: string) {
  const showing = useShowing();
  return useQuery({
    queryKey: shelfKeys.detail(tab, id),
    queryFn: () => shelvesApi.get(tab, id),
    enabled: serverReady && !!id,
    subscribed: showing,
    // `LIVE` once it turns out to be on a shared shelf.
    staleTime: (q) => (q.state.data?.shelf ? LIVE.staleTime : 60_000),
    refetchInterval: (q) => (q.state.data?.shelf ? LIVE.refetchInterval : false),
  });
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

/** The server takes 500 at most, and looks up new ones a few at a time: small batches stay inside the timeout. */
const WATCH_BATCH = 100;

/** Where-to-watch for everything loaded of a shelf, for filtering by streaming service. */
export function useWatchProvidersBatch(kind: 'movie' | 'tv', tmdbIds: string[], enabled: boolean) {
  return useQuery({
    queryKey: ['lookup', 'watch-providers-batch', kind, tmdbIds] as const,
    queryFn: async () => {
      const found: Providers = {};
      for (let i = 0; i < tmdbIds.length; i += WATCH_BATCH) {
        Object.assign(found, await lookupApi.watchProvidersBatch(tmdbIds.slice(i, i + WATCH_BATCH), kind));
      }
      return found;
    },
    enabled: serverReady && enabled && tmdbIds.length > 0,
    staleTime: 12 * 60 * 60_000,
    placeholderData: keepPreviousData,
  });
}

/** `shared`: the series is on a shared shelf, so others tick it too. */
export function useShowSeasons(id: string, shared = false) {
  const showing = useShowing();
  return useQuery({
    queryKey: shelfKeys.seasons(id),
    queryFn: () => shelvesApi.tv.seasons(id),
    enabled: serverReady,
    ...(shared ? { ...LIVE, subscribed: showing } : { staleTime: EPISODES_STALE }),
  });
}

export function useSeasonEpisodes(id: string, season: number | null, shared = false) {
  const showing = useShowing();
  return useQuery({
    queryKey: shelfKeys.episodes(id, season ?? -1),
    queryFn: () => shelvesApi.tv.episodes(id, season!),
    enabled: serverReady && season != null,
    ...(shared ? { ...LIVE, subscribed: showing } : { staleTime: EPISODES_STALE }),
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
export function useMarkSeason(id: string, shared = false) {
  const qc = useQueryClient();
  return useMutation({
    meta: { errorTitle: "Couldn't update episodes" },
    mutationFn: async ({ season, watched }: { season: number; watched: boolean }) => {
      const episodes = await qc.fetchQuery({
        queryKey: shelfKeys.episodes(id, season),
        queryFn: () => shelvesApi.tv.episodes(id, season),
        staleTime: EPISODES_STALE,
      });
      return shelvesApi.tv.setSeasonWatched(id, season, episodes.map((e) => e.number), watched);
    },
    onSuccess: (res) => (shared ? undefined : announceLinks(qc, id, res?.links)),
    onSettled: () => invalidateShelves(qc),
  });
}

/** Read a product page for the wishlist (title, image, price…); null when nothing usable was found. */
export const useLinkPreview = () => useMutation({ mutationFn: (url: string) => lookupApi.link(url) });

/** `shared`: the items are on a shared shelf, which never moves anyone's habits, so no links are announced. */
export function useShelfMutations(shared = false) {
  const qc = useQueryClient();
  const refresh = () => invalidateShelves(qc);
  const announce = (id: string, links: LinkOutcome | undefined) => {
    if (!shared) announceLinks(qc, id, links);
  };
  // A write to a shared shelf most likely failed because it changed, or isn't yours any more: look again.
  const onError = () => {
    if (shared) void refresh();
  };

  return {
    add: useMutation({
      mutationFn: ({ tab, shelfId, ...input }: NewShelfItem & { tab: ShelfTab; shelfId?: string }) =>
        shelfId ? sharedShelvesApi.add(shelfId, input) : shelvesApi.add(tab, input),
      onError,
      onSuccess: refresh,
    }),
    duplicates: useMutation({
      mutationFn: (v: { tab: ShelfTab; shelfId?: string; title: string; tmdbId?: string }) =>
        v.shelfId ? sharedShelvesApi.duplicates(v.shelfId, v.title, v.tmdbId) : shelvesApi.duplicates(v.tab, v.title, v.tmdbId),
    }),
    setStatus: useMutation({
      mutationFn: (v: { tab: ShelfTab; id: string; status: ItemStatus }) => shelvesApi.setStatus(v.tab, v.id, v.status),
      onError,
      onSuccess: (res, v) => {
        // Finishing something can complete a linked milestone, and a movie can tick a habit.
        if (v.tab !== 'wishlist') announce(v.id, res.links);
        return refresh();
      },
    }),
    remove: useMutation({
      mutationFn: (v: { tab: ShelfTab; id: string }) => shelvesApi.remove(v.tab, v.id),
      onError,
      onSuccess: () => {
        // Its links went with it, so habits stop listing it.
        if (!shared) void qc.invalidateQueries({ queryKey: linkKeys.all });
        return refresh();
      },
    }),
    showWatched: useMutation({
      mutationFn: (v: { id: string; watched: boolean }) => shelvesApi.tv.setWatched(v.id, v.watched),
      onError,
      onSuccess: (res, v) => {
        announce(v.id, res?.links);
        return refresh();
      },
    }),
    toggleEpisode: useMutation({
      meta: { errorTitle: "Couldn't update episodes" },
      mutationFn: (v: { id: string; season: number; number: number; watched: boolean }) =>
        shelvesApi.tv.toggleEpisode(v.id, v.season, v.number, v.watched),
      // Tick instantly; the refetch reconciles counts.
      onMutate: async (v) => {
        await qc.cancelQueries({ queryKey: shelfKeys.episodes(v.id, v.season) });
        qc.setQueryData<EpisodeRow[]>(shelfKeys.episodes(v.id, v.season), (old) => withWatched(old, v.number, v.watched));
      },
      onError: (_err, v) => qc.setQueryData<EpisodeRow[]>(shelfKeys.episodes(v.id, v.season), (old) => withWatched(old, v.number, !v.watched)),
      onSuccess: (res, v) => announce(v.id, res.links),
      onSettled: refresh,
    }),
    seasonWatched: useMutation({
      meta: { errorTitle: "Couldn't update episodes" },
      mutationFn: (v: { id: string; season: number; numbers: number[]; watched: boolean }) =>
        shelvesApi.tv.setSeasonWatched(v.id, v.season, v.numbers, v.watched),
      onSuccess: (res, v) => announce(v.id, res?.links),
      onSettled: refresh,
    }),
    bookEdit: useMutation({ mutationFn: (v: { id: string; fields: BookEdit }) => shelvesApi.books.update(v.id, v.fields), onSuccess: refresh, onError }),
    placeEdit: useMutation({
      mutationFn: (v: { tab: PlaceTab; id: string; fields: PlaceEdit }) => shelvesApi.places.update(v.tab, v.id, v.fields),
      onError,
      onSuccess: refresh,
    }),
    fillOverview: useMutation({ mutationFn: (id: string) => shelvesApi.books.fillOverview(id), onSuccess: refresh }),
    bookProgress: useMutation({
      mutationFn: ({ id, ...progress }: BookProgress & { id: string }) => shelvesApi.books.setProgress(id, progress),
      onError,
      onSuccess: (res, v) => {
        announce(v.id, res.links);
        return refresh();
      },
    }),
  };
}
