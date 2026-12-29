import { useCallback } from 'react';
import { Alert } from 'react-native';

import { describeError } from '@/lib/api/errors';
import type { ItemStatus, ShelfTab } from '@/lib/api/types';
import { sharedProgressNote } from '@/lib/shelf-sharing';
import { isPlaceTab, statusLabels } from '@/lib/shelves';

import { useShelfMutations } from './use-shelves';

export type ActionItem = { id: string; title: string; status: ItemStatus; episodesWatched?: number | null };

const fail = (e: unknown) => Alert.alert('Could not update', describeError(e, 'Check your connection and try again.'));

/**
 * Mark done / back to-try / start / drop / remove for items on one shelf (web `useShelfItemActions`).
 * Create it once per screen — not per row — and pass the item to each action.
 * `sharedShelf`: the name of the shared shelf the items are on, if they are.
 */
export function useShelfItemActions(tab: ShelfTab, sharedShelf?: string) {
  const m = useShelfMutations(sharedShelf != null);
  const labels = statusLabels(tab);
  const { setStatus, remove: removeItem, showWatched } = m;
  // `mutate` is stable across renders (the mutation objects are not), so the row callbacks can be too.
  const { mutate: mutateStatus } = setStatus;
  const { mutate: mutateRemove } = removeItem;
  const { mutate: mutateWatched } = showWatched;

  /** True while a write for this item is in flight. */
  const isBusy = (id: string) =>
    (setStatus.isPending && setStatus.variables?.id === id) ||
    (removeItem.isPending && removeItem.variables?.id === id) ||
    (showWatched.isPending && showWatched.variables?.id === id);

  const status = useCallback(
    (item: ActionItem, next: ItemStatus) => mutateStatus({ tab, id: item.id, status: next }, { onError: fail }),
    [mutateStatus, tab],
  );

  const setDone = useCallback(
    (item: ActionItem, done: boolean) => {
      if (tab !== 'tv') return status(item, done ? 'done' : 'to_try');
      const n = item.episodesWatched ?? 0;
      const run = () => mutateWatched({ id: item.id, watched: done }, { onError: fail });
      if (done || n === 0) return run();
      const count = `${n} watched episode${n === 1 ? '' : 's'}`;
      const title = sharedShelf ? `Clear ${count} of “${item.title}” for everyone?` : `Clear ${count}?`;
      Alert.alert(title, sharedShelf ? sharedProgressNote(sharedShelf) : `“${item.title}” goes back to ${labels.toTry.toLowerCase()}.`, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Clear', style: 'destructive', onPress: run },
      ]);
    },
    [tab, status, mutateWatched, labels.toTry, sharedShelf],
  );

  /** Books only — series move to "watching" on their own as episodes are ticked. */
  const startReading = (item: ActionItem) => tab === 'book' && status(item, 'in_progress');

  /** Drop a series, pause a book or skip a place; resuming puts it back where its progress says. */
  const setAbandoned = (item: ActionItem, abandoned: boolean) => {
    const isPlace = isPlaceTab(tab);
    if (tab !== 'tv' && tab !== 'book' && !isPlace) return;
    status(item, abandoned ? 'abandoned' : isPlace || (tab === 'tv' && !item.episodesWatched) ? 'to_try' : 'in_progress');
  };

  const remove = useCallback(
    (item: ActionItem, onRemoved?: () => void) =>
      Alert.alert(
        sharedShelf ? `Remove “${item.title}” from “${sharedShelf}”?` : `Remove “${item.title}”?`,
        sharedShelf ? 'It goes for everyone on the shelf, with its notes and progress.' : 'It will be taken off your shelf.',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Remove',
            style: 'destructive',
            onPress: () => mutateRemove({ tab, id: item.id }, { onSuccess: () => onRemoved?.(), onError: fail }),
          },
        ],
      ),
    [mutateRemove, tab, sharedShelf],
  );

  return { labels, isBusy, setDone, startReading, setAbandoned, remove };
}
