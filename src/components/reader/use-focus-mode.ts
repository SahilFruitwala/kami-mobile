import { useEffect, useState } from 'react';
import { AccessibilityInfo, BackHandler, Platform } from 'react-native';

import { useLatest } from '@/hooks/use-latest';

/**
 * Focus mode: only the text, with a dock of controls that a tap on the page hides and brings back.
 * Lasts while the article is open, as on the web. Android's back button first asks `onBack` (which
 * returns true if it closed something), then leaves focus, and only then leaves the article.
 */
export function useFocusMode(onBack: () => boolean) {
  const [on, setOn] = useState(false);
  const [dock, setDock] = useState(true);
  // Tapping the page to find the controls is no use without sight of it: keep them there.
  const [screenReader, setScreenReader] = useState(false);
  const latest = useLatest(onBack);

  useEffect(() => {
    if (!on) return;
    let alive = true;
    // react-native-web always answers true.
    if (Platform.OS !== 'web') void AccessibilityInfo.isScreenReaderEnabled().then((v) => alive && setScreenReader(v));
    const reader = AccessibilityInfo.addEventListener('screenReaderChanged', setScreenReader);
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!latest.current()) setOn(false);
      return true;
    });
    return () => {
      alive = false;
      reader.remove();
      back.remove();
    };
  }, [on, latest]);

  return {
    on,
    dockVisible: on && (dock || screenReader),
    enter: () => {
      setDock(true);
      setOn(true);
    },
    exit: () => setOn(false),
    toggleDock: () => setDock((v) => !v),
  };
}
