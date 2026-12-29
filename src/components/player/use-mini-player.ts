import { useGlobalSearchParams, useSegments } from 'expo-router';
import { useEffect } from 'react';
import { create } from 'zustand';

import { miniPlayerPlace } from '@/lib/narration/placement';
import { useNarrationStore } from '@/lib/narration/player';

/** Fixed, so toasts can float clear of it. */
export const MINI_PLAYER_HEIGHT = 58;

const useFocusedReader = create<{ id: string | null }>(() => ({ id: null }));

/** The reader calls this while focus mode has put its controls away: nothing but the text shows then. */
export function useHideMiniPlayer(articleId: string, hidden: boolean) {
  useEffect(() => {
    if (!hidden) return;
    useFocusedReader.setState({ id: articleId });
    return () => useFocusedReader.setState((s) => (s.id === articleId ? { id: null } : s));
  }, [articleId, hidden]);
}

/** Where the mini player shows on the current screen, if at all. */
export function useMiniPlayerPlace() {
  const segments = useSegments();
  const { id } = useGlobalSearchParams<{ id?: string }>();
  const playingId = useNarrationStore((s) => s.articleId);
  const focusedId = useFocusedReader((s) => s.id);
  return miniPlayerPlace({ segments, openId: id, playingId, focusedId });
}
