import { router } from 'expo-router';
import { useEffect } from 'react';

import { showToast } from '@/components/toast';
import { allSaved, summarize, type BulkOutcome } from '@/lib/bulk-save';
import { isBulkSaveWatched, retryBulkSave, startBulkSave, useBulkSaveStore, watchBulkSave } from '@/lib/bulk-save-store';

/** Runs to the end even if the Add screen is closed meanwhile. */
async function finish(saving: Promise<BulkOutcome[] | null>) {
  const outcomes = await saving;
  if (!outcomes) return;
  const watched = isBulkSaveWatched();
  if (allSaved(outcomes)) {
    showToast(summarize(outcomes));
    if (watched && router.canGoBack()) router.back();
  } else if (!watched) {
    showToast(summarize(outcomes), { label: 'See links', onPress: () => router.push('/add') });
  }
}

export const saveInBulk = (urls: string[]) => void finish(startBulkSave(urls));
export const retryFailed = () => void finish(retryBulkSave());

/** For the screen that shows the bulk save: true while there is a run or its results to show. */
export function useBulkRun(): boolean {
  useEffect(() => watchBulkSave(), []);
  return useBulkSaveStore((s) => s.busy || s.outcomes !== null);
}
