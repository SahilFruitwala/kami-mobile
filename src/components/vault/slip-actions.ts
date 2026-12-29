import * as Clipboard from 'expo-clipboard';

import { showToast } from '@/components/toast';
import type { HighlightColorId } from '@/lib/api/types';
import type { VaultSlip } from '@/lib/db/items';
import { removeHighlight, restoreHighlight, setFavorited, updateHighlight } from '@/lib/library-actions';

/** What a slip's buttons do, each with the web's message. Failures are told, never thrown. */

async function attempt(run: () => Promise<unknown>, failed: string, done?: () => void) {
  try {
    await run();
  } catch {
    return showToast(failed);
  }
  done?.();
}

export const copyText = (text: string, message: string) => attempt(() => Clipboard.setStringAsync(text), 'Copy failed', () => showToast(message));

export const toggleFavorite = ({ item }: VaultSlip) =>
  attempt(
    () => setFavorited([item.id], !item.favorited),
    'Could not update Favorites',
    () => showToast(item.favorited ? 'Removed from Favorites' : 'Added to Favorites'),
  );

export const deleteSlip = ({ item, highlight }: VaultSlip) =>
  attempt(
    () => removeHighlight(item.id, highlight.id),
    'Could not delete the highlight',
    () =>
      showToast(highlight.note ? 'Highlight and its note deleted' : 'Highlight deleted', {
        label: 'Undo',
        onPress: () => void attempt(() => restoreHighlight(item.id, highlight), 'Could not restore the highlight'),
      }),
  );

/** Save what changed. A note that was cleared can be brought back. */
export async function saveSlip({ item, highlight }: VaultSlip, next: { color: HighlightColorId; note: string }) {
  const note = next.note.trim();
  const noteChanged = note !== highlight.note;
  const change = { ...(next.color !== highlight.color ? { color: next.color } : {}), ...(noteChanged ? { note } : {}) };
  if (!Object.keys(change).length) return;
  await attempt(
    () => updateHighlight(item.id, highlight.id, change),
    'Could not save the highlight',
    () => {
      if (noteChanged && !note) {
        showToast('Note deleted', {
          label: 'Undo',
          onPress: () => void attempt(() => updateHighlight(item.id, highlight.id, { note: highlight.note }), 'Could not restore the note'),
        });
      } else showToast(!noteChanged ? 'Ink changed' : highlight.note ? 'Note updated' : 'Note added');
    },
  );
}
