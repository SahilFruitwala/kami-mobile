import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { removeItems, saveLink, type SaveResult } from '@/lib/library-actions';
import { usePrefs } from '@/lib/prefs';

import { ThemedText } from './themed-text';
import { showToast } from './toast';
import { Button } from './ui';

/** Confirm a save with a toast; Undo deletes it again (and leaves the article if we opened it). */
export function toastSaved(res: Extract<SaveResult, { ok: true }>, opts: { opened: boolean }) {
  if (res.existing) return showToast('Already in your library');
  showToast(res.pending ? 'Saved — the full text follows when KAMI can fetch it' : 'Saved to your library', {
    label: 'Undo',
    onPress: () => {
      if (opts.opened && router.canGoBack()) router.back();
      void removeItems([res.id]);
    },
  });
}

/**
 * Save a link handed to the app (share sheet, `kamimobile://save?url=`), then open it.
 * `url` undefined = still waiting for the payload; null = nothing usable arrived.
 */
export function SaveFlow({ url }: { url: string | null | undefined }) {
  const theme = useTheme();
  const started = useRef(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!url || started.current) return;
    started.current = true;
    void saveLink(url).then((res) => {
      if (!res.ok) return setError(res.error);
      // "Save silently" stays in the library; otherwise open what was saved.
      const open = usePrefs.getState().prefs.afterShare === 'open' || res.existing;
      if (open) router.replace({ pathname: '/article/[id]', params: { id: res.id } });
      else router.dismissTo('/');
      toastSaved(res, { opened: open });
    });
  }, [url]);

  const failed = url === null || error;
  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: theme.background }]}>
      <View style={styles.center}>
        {failed ? (
          <>
            <ThemedText type="heading">Nothing to save</ThemedText>
            <ThemedText themeColor="textSecondary" style={styles.text}>
              {error ?? 'KAMI saves links. Share a web page, or text that contains a link.'}
            </ThemedText>
            <Button label="Go to library" onPress={() => router.replace('/')} />
          </>
        ) : (
          <>
            <ActivityIndicator color={theme.textSecondary} />
            <ThemedText themeColor="textSecondary">Saving…</ThemedText>
          </>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.three, padding: Spacing.four },
  text: { textAlign: 'center' },
});
