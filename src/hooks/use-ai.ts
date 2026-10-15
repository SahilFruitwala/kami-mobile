import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';

import { aiApi } from '@/lib/api/ai';
import { patchItemLocal } from '@/lib/db/items';
import { usePrefs } from '@/lib/prefs';
import { serverReady } from '@/lib/server-ready';

export const aiKeys = {
  all: ['ai'] as const,
  status: () => ['ai', 'status'] as const,
  summary: (id: string) => ['ai', 'summary', id] as const,
  recap: () => ['ai', 'recap'] as const,
  search: (q: string) => ['ai', 'search', q] as const,
  feedDigest: (feedId: string | null) => ['ai', 'feed-digest', feedId] as const,
  entrySummary: (id: string) => ['ai', 'entry-summary', id] as const,
};

/** What the server's AI can do; AI buttons stay hidden while unknown or when it's off (web `useAiStatus`). */
export function useAiStatus() {
  const query = useQuery({ queryKey: aiKeys.status(), queryFn: aiApi.status, enabled: serverReady, staleTime: 30 * 60_000, retry: false });
  return { enabled: query.data?.enabled ?? false, semanticSearch: query.data?.semanticSearch ?? false };
}

/** One indexing run per app session; later saves are picked up next launch. */
let indexingStarted = false;
const MAX_INDEX_ROUNDS = 25;

/** Keep the semantic index current: embed new or changed articles and highlights in small batches. */
export function useLibraryIndexer() {
  const { semanticSearch } = useAiStatus();
  useEffect(() => {
    if (!semanticSearch || indexingStarted) return;
    indexingStarted = true;
    // Not tied to the screen: a run finishes even if the user navigates away.
    void (async () => {
      for (let round = 0; round < MAX_INDEX_ROUNDS; round++) {
        try {
          const progress = await aiApi.index();
          if (!progress.enabled || progress.indexed === 0 || progress.remaining === 0) return;
        } catch {
          // Rate limited, offline or provider trouble: try again next launch.
          indexingStarted = false;
          return;
        }
      }
    })();
  }, [semanticSearch]);
}

const MAX_ORGANIZE_ROUNDS = 200;
let organizing: Promise<number> | null = null;

/**
 * File untagged, unfiled articles in small server batches. The server saves the tags and folder;
 * each result is mirrored into the local db. One run at a time; resolves with how many were filed.
 */
export function organizeLibrary(onProgress?: (remaining: number, filed: number) => void): Promise<number> {
  if (organizing) return organizing;
  organizing = (async () => {
    const tried: string[] = [];
    let filed = 0;
    try {
      for (let round = 0; round < MAX_ORGANIZE_ROUNDS; round++) {
        const progress = await aiApi.organize(tried);
        if (!progress.enabled) break;
        for (const d of progress.done) await patchItemLocal(d.id, { tags: d.tags, folderId: d.folderId });
        filed += progress.done.length;
        tried.push(...progress.attempted);
        onProgress?.(progress.remaining, filed);
        if (progress.remaining === 0 || progress.attempted.length === 0) break;
      }
    } finally {
      organizing = null;
    }
    return filed;
  })();
  return organizing;
}

let autoOrganizeStarted = false;

/** Quietly file whatever is untouched, once per app session (Settings → Auto-organize). */
export function useAutoOrganize() {
  const { enabled } = useAiStatus();
  const auto = usePrefs((s) => s.prefs.autoOrganize);
  useEffect(() => {
    if (!enabled || !auto || autoOrganizeStarted) return;
    autoOrganizeStarted = true;
    organizeLibrary().catch(() => {
      autoOrganizeStarted = false;
    });
  }, [enabled, auto]);
}
