import { useInfiniteQuery, useMutation, useQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';

import { feedsApi, type FeedEntry, type FeedEntryPage, type FeedEntryView } from '@/lib/api/feeds';
import { saveExtracted } from '@/lib/library-actions';
import { serverReady } from '@/lib/server-ready';

export const feedKeys = {
  all: ['feeds'] as const,
  overview: ['feeds', 'overview'] as const,
  /** Every cached entries list (all views and feeds). */
  allEntries: ['feeds', 'entries'] as const,
  entries: (view: FeedEntryView, feedId: string | null) => ['feeds', 'entries', view, feedId] as const,
};

export const useFeedsOverview = () => useQuery({ queryKey: feedKeys.overview, queryFn: feedsApi.overview, enabled: serverReady });

export function useFeedEntries(view: FeedEntryView, feedId: string | null) {
  return useInfiniteQuery({
    queryKey: feedKeys.entries(view, feedId),
    enabled: serverReady,
    initialPageParam: null as FeedEntryPage['nextCursor'],
    queryFn: ({ pageParam }) => feedsApi.entries({ view, feedId: feedId ?? undefined, cursor: pageParam, limit: 30 }),
    getNextPageParam: (last) => last.nextCursor,
  });
}

type Pages = InfiniteData<FeedEntryPage, FeedEntryPage['nextCursor']>;

/** Patch matching entries in every cached entries list. */
function patchEntries(qc: ReturnType<typeof useQueryClient>, ids: string[] | 'all', patch: (e: FeedEntry) => FeedEntry) {
  qc.setQueriesData<Pages>({ queryKey: feedKeys.allEntries }, (old) =>
    old && { ...old, pages: old.pages.map((p) => ({ ...p, entries: p.entries.map((e) => (ids === 'all' || ids.includes(e.id) ? patch(e) : e)) })) },
  );
}

const withState = (state: FeedEntry['state']) => (e: FeedEntry): FeedEntry => (e.state === 'saved' && state === 'read' ? e : { ...e, state });

export function useFeedActions() {
  const qc = useQueryClient();
  const refreshLists = () => {
    void qc.invalidateQueries({ queryKey: feedKeys.all });
  };

  /** Mark read (optimistic). Read → unread isn't offered by the API; "unread" views simply refetch. */
  const markRead = useMutation({
    mutationFn: (ids: string[]) => feedsApi.markRead(ids),
    onMutate: (ids) => patchEntries(qc, ids, withState('read')),
    onSuccess: () => void qc.invalidateQueries({ queryKey: feedKeys.overview }),
    onError: refreshLists,
  });

  const markAllRead = useMutation({
    mutationFn: (feedId: string | null) => feedsApi.markAllRead(feedId ?? undefined),
    onMutate: (feedId) => patchEntries(qc, 'all', (e) => (feedId && e.feedId !== feedId ? e : withState('read')(e))),
    onSettled: refreshLists,
  });

  /** Build a library article from the entry and keep it locally; the server marks the entry saved. */
  const save = useMutation({
    mutationFn: async (id: string) => {
      const res = await feedsApi.article(id);
      if (!res.ok) throw new Error(res.error);
      if ('article' in res) await saveExtracted(res.article);
      return id;
    },
    onSuccess: (id) => {
      patchEntries(qc, [id], (e) => ({ ...e, state: 'saved' }));
      void qc.invalidateQueries({ queryKey: feedKeys.overview });
    },
  });

  const add = useMutation({ mutationFn: (url: string) => feedsApi.add(url), onSuccess: refreshLists });
  const remove = useMutation({ mutationFn: (id: string) => feedsApi.remove(id), onSuccess: refreshLists });
  const rename = useMutation({ mutationFn: (v: { id: string; title: string | null }) => feedsApi.rename(v.id, v.title), onSuccess: refreshLists });
  const inbox = useMutation({
    mutationFn: (rotate: boolean) => feedsApi.inbox(rotate),
    onSuccess: (data) => qc.setQueryData(feedKeys.overview, (old: Awaited<ReturnType<typeof feedsApi.overview>> | undefined) => old && { ...old, inbox: data }),
  });

  /** Poll the user's feeds in bounded batches (the server caps each request). */
  const refresh = useMutation({
    mutationFn: async (opts: { feedId?: string; force?: boolean } = {}) => {
      let newEntries = 0;
      for (let i = 0; i < 8; i++) {
        const r = await feedsApi.refresh(opts);
        newEntries += r.newEntries;
        if (!r.remaining || opts.feedId) break;
      }
      return newEntries;
    },
    onSettled: refreshLists,
  });

  return { markRead, markAllRead, save, add, remove, rename, inbox, refresh };
}
