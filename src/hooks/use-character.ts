import { useUser } from '@clerk/expo';
import { useState } from 'react';

import { showToast } from '@/components/toast';
import { API_URL } from '@/lib/api/client';
import { characterById, resolveCharacter, saveCharacter, type CharacterId } from '@/lib/characters';
import { usePrefs } from '@/lib/prefs';
import { readerImage } from '@/lib/reader-images';

/** The signed-in user's portrait and how to change it. Only use where Clerk is configured. */
export function useCharacter() {
  const { user } = useUser();
  const local = usePrefs((s) => s.prefs.character);
  /** The pick being saved, shown before the account confirms it. */
  const [pending, setPending] = useState<CharacterId | null>(null);

  const displayId = pending ?? (user ? resolveCharacter(user, local) : null);
  const source = displayId ? characterById(displayId).image : (user?.imageUrl ?? null);

  const select = async (id: CharacterId) => {
    if (!user || pending) return;
    setPending(id);
    usePrefs.getState().setPrefs({ character: { userId: user.id, id } });
    try {
      // On React Native, Clerk takes the image as a base64 string; readerImage returns a data URL.
      await saveCharacter(user, id, (path) => readerImage(`${API_URL}${path}`));
    } catch {
      showToast('Could not save your character — try again.');
    } finally {
      setPending(null);
    }
  };

  return { displayId, source, saving: pending !== null, select };
}
