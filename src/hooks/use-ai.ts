import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

import { aiApi } from '@/lib/api/ai';
import { libraryApi } from '@/lib/api/library';
import type { LibraryItem } from '@/lib/api/types';
import { applyServerCopy, patchItemLocal, patchItemsLocal, type LocalItem } from '@/lib/db/items';
import { keepItemImages } from '@/lib/library-actions';
import { usePrefs } from '@/lib/prefs';
import { serverReady } from '@/lib/server-ready';

export const aiKeys = {
  all: ['ai'] as const,
  status: () => [...aiKeys.all, 'status'] as const,
  summary: (id: string) => [...aiKeys.all, 'summary', id] as const,
};

/**
 * Whether AI features can run. `available`: this account has them on the server. `enabled`: that, and
 * the user agreed to their articles being sent (lib/ai-consent.ts). Nothing may call a model otherwise.
 */
export function useAiStatus() {
  const q = useQuery({ queryKey: aiKeys.status(), queryFn: aiApi.status, enabled: serverReady, staleTime: 5 * 60_000 });
  const consent = usePrefs((s) => s.prefs.aiConsent);
  const available = q.data?.enabled === true;
  return { available, enabled: available && consent, narration: q.data?.narration === true, loading: q.isPending && serverReady };
}

const MAX_ORGANIZE_ROUNDS = 40;
let organizing: Promise<number> | null = null;

/**
 * File untagged, unfiled articles batch by batch. The server saves each result, so it is only
 * mirrored into SQLite here. One run at a time; resolves to how many were filed.
 */
export function organizeLibrary(onProgress?: (remaining: number) => void): Promise<number> {
  if (organizing) return organizing;
  organizing = (async () => {
    const tried: string[] = [];
    let filed = 0;
    try {
      for (let round = 0; round < MAX_ORGANIZE_ROUNDS; round++) {
        const progress = await aiApi.organize(tried);
        if (!progress.enabled) break;
        await patchItemsLocal(progress.done.map((d) => ({ id: d.id, patch: { tags: d.tags, ...(d.folderId ? { folderId: d.folderId } : {}) } })));
        filed += progress.done.length;
        tried.push(...progress.attempted);
        onProgress?.(progress.remaining);
        if (progress.remaining === 0 || progress.attempted.length === 0) break;
      }
    } finally {
      organizing = null;
    }
    return filed;
  })();
  return organizing;
}

/** Quietly file whatever is untouched, once per launch, when the preference and the server allow it. */
let autoOrganizeStarted = false;
export function useAutoOrganize() {
  const { enabled } = useAiStatus();
  const auto = usePrefs((s) => s.prefs.autoOrganize);
  useEffect(() => {
    if (!enabled || !auto || autoOrganizeStarted) return;
    autoOrganizeStarted = true;
    void organizeLibrary().catch(() => {
      autoOrganizeStarted = false; // rate limited or provider trouble: try again next time
    });
  }, [enabled, auto]);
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
