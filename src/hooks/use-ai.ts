import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

import { aiApi } from '@/lib/api/ai';
import { libraryApi } from '@/lib/api/library';
import type { LibraryItem } from '@/lib/api/types';
import { applyServerCopy, patchItemLocal, type LocalItem } from '@/lib/db/items';
import { keepItemImages } from '@/lib/library-actions';
import { serverReady } from '@/lib/server-ready';

export const aiKeys = {
  all: ['ai'] as const,
  status: () => [...aiKeys.all, 'status'] as const,
  summary: (id: string) => [...aiKeys.all, 'summary', id] as const,
};

/** Whether this account may use AI features. Disabled (not hidden) when the server says no. */
export function useAiStatus() {
  const q = useQuery({ queryKey: aiKeys.status(), queryFn: aiApi.status, enabled: serverReady, staleTime: 5 * 60_000 });
  return { enabled: q.data?.enabled === true, narration: q.data?.narration === true, loading: q.isPending && serverReady };
}

export function useArticleSummary(id: string, enabled: boolean) {
  const qc = useQueryClient();
  const query = useQuery({ queryKey: aiKeys.summary(id), queryFn: () => aiApi.summary(id), enabled: enabled && serverReady });
  const summarize = useMutation({
    mutationFn: () => aiApi.summarize(id),
    onSuccess: (data) => qc.setQueryData(aiKeys.summary(id), data),
  });
  return { query, summarize };
}

/** Mirror the server's copy of an article into SQLite (text + Tidy state only). */
async function mirror(item: LibraryItem) {
  await applyServerCopy(item.id, item);
  keepItemImages(item);
}

export function useAutoTag(id: string) {
  return useMutation({
    mutationFn: () => aiApi.autoTag(id),
    // Already saved on the server; mirror the tags locally without queueing another write.
    onSuccess: ({ tags }) => patchItemLocal(id, { tags }),
  });
}

export function useTidy(id: string) {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: aiKeys.summary(id) });
  const tidy = useMutation({
    mutationFn: () => aiApi.tidy(id),
    onSuccess: async (r) => {
      await mirror(r.item);
      void refresh();
    },
  });
  const restore = useMutation({
    mutationFn: () => aiApi.restoreOriginal(id),
    onSuccess: async (item) => {
      await mirror(item);
      void refresh();
    },
  });
  return { tidy, restore };
}

// Articles already asked about this session: one nudge each.
const checked = new Set<string>();
/** A save made moments ago is still being tidied by the server; give it this long before asking. */
const FRESH_SAVE_MS = 60_000;
const FRESH_WAIT_MS = 15_000;

/**
 * Single saves are tidied by the server in the background, so the local copy goes stale. Once the
 * reader opens a still-`pending` article, pick up the server's result (or ask for the clean-up when
 * it is an older save). Quiet: failures just leave the article as saved.
 */
export function useAutoTidy(item: LocalItem, enabled: boolean) {
  const { id, savedAt, tidyState, contentHtml } = item;
  const pending = enabled && tidyState === 'pending' && !!contentHtml;
  useEffect(() => {
    if (!pending || checked.has(id)) return;
    let cancelled = false;
    const take = async (next: LibraryItem | null) => {
      if (cancelled || !next?.contentHtml || next.tidyState === 'pending') return;
      await mirror(next);
    };
    // Counted as asked only once the request goes out, so leaving the reader early doesn't use up the try.
    const pull = () => {
      checked.add(id);
      return libraryApi.items.get(id).then(take, () => undefined);
    };
    if (Date.now() - savedAt < FRESH_SAVE_MS) {
      const timer = setTimeout(() => void pull(), FRESH_WAIT_MS);
      return () => {
        cancelled = true;
        clearTimeout(timer);
      };
    }
    checked.add(id);
    aiApi.tidy(id).then((r) => take(r.item), () => libraryApi.items.get(id).then(take, () => undefined));
    return () => {
      cancelled = true;
    };
  }, [pending, id, savedAt]);
}
