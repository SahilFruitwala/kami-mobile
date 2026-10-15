import * as Speech from 'expo-speech';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

/**
 * Read text aloud block by block. `speaking` is the index of the block being read (null when
 * silent). Stops when the app leaves the foreground or the screen unmounts.
 */
export function useReadAloud({ rate, voice }: { rate: number; voice: string | null }) {
  const [speaking, setSpeaking] = useState<number | null>(null);
  // Bumped on every start/stop so callbacks from an earlier run are ignored.
  const run = useRef(0);

  const stop = useCallback(() => {
    run.current++;
    void Speech.stop();
    setSpeaking(null);
  }, []);

  const start = (blocks: readonly string[], from: number) => {
    const mine = ++run.current;
    const next = (index: number) => {
      if (mine !== run.current) return;
      const text = blocks[index];
      if (text == null) return setSpeaking(null);
      setSpeaking(index);
      Speech.speak(text, {
        rate,
        voice: voice ?? undefined,
        onDone: () => next(index + 1),
        onError: () => {
          if (mine === run.current) setSpeaking(null);
        },
      });
    };
    next(from);
  };

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => s !== 'active' && stop());
    return () => {
      sub.remove();
      stop();
    };
  }, [stop]);

  return { speaking, start, stop };
}
