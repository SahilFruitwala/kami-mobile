import { Alert } from 'react-native';

import type { ItemStatus, ShelfTab } from '@/lib/api/types';
import { statusLabels } from '@/lib/shelves';

import { useShelfMutations } from './use-shelves';
import { describeError } from '@/lib/api/errors';

export type ActionItem = { id: string; title: string; status: ItemStatus; episodesWatched?: number | null };

const fail = (e: unknown) => Alert.alert('Could not update', describeError(e, 'Check your connection and try again.'));

/** Mark done / back to-try / start / drop / remove for one shelf item (web `useShelfItemActions`). */
export function useShelfItemActions(tab: ShelfTab, item: ActionItem | null | undefined) {
  const m = useShelfMutations();
  const labels = statusLabels(tab);
  const busy = m.setStatus.isPending || m.remove.isPending || m.showWatched.isPending;

  const status = (next: ItemStatus) => item && m.setStatus.mutate({ tab, id: item.id, status: next }, { onError: fail });

  function setDone(done: boolean) {
    if (!item) return;
    if (tab === 'tv') {
      const n = item.episodesWatched ?? 0;
      const run = () => m.showWatched.mutate({ id: item.id, watched: done }, { onError: fail });
      if (!done && n > 0) {
        return Alert.alert(`Clear ${n} watched episode${n === 1 ? '' : 's'}?`, `“${item.title}” goes back to ${labels.toTry.toLowerCase()}.`, [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Clear', style: 'destructive', onPress: run },
        ]);
      }
      return run();
    }
    status(done ? 'done' : 'to_try');
  }

  /** Books only — series move to "watching" on their own as episodes are ticked. */
  const startReading = () => tab === 'book' && status('in_progress');

  /** Drop a series or abandon a book; resuming puts it back where its progress says. */
  function setAbandoned(abandoned: boolean) {
    if (!item || (tab !== 'tv' && tab !== 'book')) return;
    status(abandoned ? 'abandoned' : tab === 'tv' && !item.episodesWatched ? 'to_try' : 'in_progress');
  }

  function remove(onRemoved?: () => void) {
    if (!item) return;
    Alert.alert(`Remove “${item.title}”?`, 'It will be taken off your shelf.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => m.remove.mutate({ tab, id: item.id }, { onSuccess: () => onRemoved?.(), onError: fail }),
      },
    ]);
  }

  return { busy, labels, setDone, startReading, setAbandoned, remove };
}
