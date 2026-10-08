import { Alert } from 'react-native';

import { statusLabels, totalEpisodes } from '@/lib/shelves';
import { useStore } from '@/lib/store';
import type { ShelfItem } from '@/lib/types';

/** Mark done / back to planned / start / drop / remove for one shelf item (web `useShelfItemActions`). */
export function useShelfActions(item: ShelfItem | undefined) {
  const { setShelfStatus, setEpisodesWatched, deleteShelfItem } = useStore.getState();
  const labels = statusLabels(item?.kind ?? 'movie');

  function setDone(done: boolean) {
    if (!item) return;
    const tracked = item.kind === 'series' && totalEpisodes(item.seasons) > 0;
    if (!done && tracked && (item.watched?.length ?? 0) > 0) {
      const n = item.watched!.length;
      return Alert.alert(`Clear ${n} watched episode${n === 1 ? '' : 's'}?`, `“${item.title}” goes back to ${labels.planned.toLowerCase()}.`, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Clear', style: 'destructive', onPress: () => setEpisodesWatched(item.id, false) },
      ]);
    }
    if (tracked) return setEpisodesWatched(item.id, done);
    setShelfStatus(item.id, done ? 'done' : 'planned');
  }

  /** Books only — series move to "watching" on their own as episodes are ticked. */
  function startReading() {
    if (item?.kind === 'book') setShelfStatus(item.id, 'active');
  }

  /** Drop a series or abandon a book; resuming puts it back where its progress says. */
  function setAbandoned(abandoned: boolean) {
    if (!item) return;
    setShelfStatus(item.id, abandoned ? 'abandoned' : (item.progress ?? 0) > 0 ? 'active' : 'planned');
  }

  function remove(onRemoved?: () => void) {
    if (!item) return;
    Alert.alert(`Remove “${item.title}”?`, 'It will be taken off your shelf.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => {
          onRemoved?.();
          deleteShelfItem(item.id);
        },
      },
    ]);
  }

  return { labels, setDone, startReading, setAbandoned, remove };
}
