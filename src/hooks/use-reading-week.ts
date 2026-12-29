import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNetworkState } from 'expo-network';
import { useFocusEffect, useNavigation } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import { compassKeys, deviceZone } from '@/hooks/use-compass';
import { usePendingWrites } from '@/hooks/use-library';
import { orNull } from '@/lib/api/client';
import { readingWeekApi } from '@/lib/api/reading-week';
import { serverReady } from '@/lib/server-ready';

const KEY = ['reading-week'] as const;

/** Wait this long after the last queued write is sent, so archiving a run of articles asks once. */
const SETTLE_MS = 1_000;

/**
 * This week's counts. Looks again on every visit to the tab, on return to the app, and once local
 * writes have reached the server, which does the counting. `data` is null on a server without it.
 */
export function useReadingWeek() {
  const client = useQueryClient();
  const navigation = useNavigation();
  const { data: pending } = usePendingWrites();
  const offline = useNetworkState().isConnected === false;
  const query = useQuery({
    queryKey: KEY,
    queryFn: () => orNull(readingWeekApi.get(deviceZone())),
    enabled: serverReady && !offline,
    // A server without the endpoint is asked once, not on every visit.
    staleTime: (q) => (q.state.data === null ? Infinity : 0),
  });

  useFocusEffect(
    useCallback(() => {
      const look = () => {
        void client.refetchQueries({ queryKey: KEY, stale: true }, { cancelRefetch: false });
        // The review link beside it opens and closes with the day.
        void client.refetchQueries({ queryKey: compassKeys.all, exact: true, stale: true }, { cancelRefetch: false });
      };
      look();
      // iOS also passes through `inactive` for Control Center and alerts: only a real return counts.
      let away = false;
      const sub = AppState.addEventListener('change', (s) => {
        if (s === 'background') away = true;
        else if (s === 'active' && away) {
          away = false;
          look();
        }
      });
      return () => sub.remove();
    }, [client]),
  );

  const before = useRef(0);
  useEffect(() => {
    if (pending === undefined) return;
    const sent = before.current > 0 && pending === 0;
    before.current = pending;
    // Behind another screen, the next visit looks anyway.
    if (!sent || !navigation.isFocused()) return;
    const timer = setTimeout(() => {
      // A count already on its way may have been made before the write arrived.
      void client.cancelQueries({ queryKey: KEY }).then(() => client.refetchQueries({ queryKey: KEY, stale: true }));
    }, SETTLE_MS);
    return () => clearTimeout(timer);
  }, [pending, navigation, client]);

  return { ...query, offline };
}
