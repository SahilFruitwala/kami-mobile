import { useAuth } from '@clerk/expo';
import { useEffect, useMemo, type ReactNode } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';

import { showToast } from '@/components/toast';
import { authEnabled } from '@/lib/auth/provider';
import { onDbChange } from '@/lib/db';
import { getItem } from '@/lib/db/items';
import { forgetArticle, saveOnLeave, setAccount, useNarrationStore } from '@/lib/narration/player';
import { lastSyncAt } from '@/lib/sync/bootstrap';

import { MiniPlayer } from './mini-player';
import { useMiniPlayerPlace } from './use-mini-player';

/** The signed-in account; null when signed out, undefined until that is known. */
const useAccountId: () => string | null | undefined = authEnabled
  ? function useClerkAccountId() {
      const { isLoaded, userId } = useAuth();
      return isLoaded ? (userId ?? null) : undefined;
    }
  : () => 'local';

/** Forget articles that are no longer in the library, wherever they were deleted. */
async function forgetDeleted() {
  const { articleId, last } = useNarrationStore.getState();
  for (const id of new Set([articleId, last])) {
    if (!id || (await getItem(id))) continue;
    // A library being downloaded again is empty at first; wait for all of it.
    if (!authEnabled || (await lastSyncAt()) !== null) forgetArticle(id);
  }
}

/**
 * Mounted once around the navigator: ties the app's one narration player to the account, the library
 * and the app's life cycle, and shows the mini player under pushed screens (the tabs place their own).
 */
export function NarrationHost({ children }: { children: ReactNode }) {
  const account = useAccountId();
  const error = useNarrationStore((s) => s.error);
  const place = useMiniPlayerPlace();
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (account !== undefined) setAccount(account);
  }, [account]);

  useEffect(() => {
    if (error) showToast(error.message);
  }, [error]);

  useEffect(() => {
    const app = AppState.addEventListener('change', (s) => s === 'background' && saveOnLeave());
    const off = onDbChange(() => void forgetDeleted().catch(() => undefined), ['items', 'meta']);
    return () => {
      app.remove();
      off();
    };
  }, []);

  // The bar takes the bottom safe area, so the screens above it must not leave room for it again.
  const under = place === 'pushed';
  const inner = useMemo(() => (under ? { ...insets, bottom: 0 } : insets), [under, insets]);
  return (
    <View style={styles.flex}>
      <View style={styles.flex}>
        <SafeAreaInsetsContext.Provider value={inner}>{children}</SafeAreaInsetsContext.Provider>
      </View>
      {under ? <MiniPlayer bottomInset={insets.bottom} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({ flex: { flex: 1 } });
