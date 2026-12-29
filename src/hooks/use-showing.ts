import { useIsFocused } from 'expo-router';
import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

/**
 * For anything on a shared shelf: other people change it, so it is fetched again on coming back to
 * it and every half minute. Pair with `subscribed: useShowing()` so it only runs while on screen.
 */
export const LIVE = { staleTime: 5_000, refetchInterval: 30_000 };

const subscribe = (onChange: () => void) => {
  const sub = AppState.addEventListener('change', onChange);
  return () => sub.remove();
};
const inForeground = () => AppState.currentState !== 'background';

/** True while this screen is the one being looked at. */
export function useShowing(): boolean {
  const focused = useIsFocused();
  const foreground = useSyncExternalStore(subscribe, inForeground, () => true);
  return focused && foreground;
}
