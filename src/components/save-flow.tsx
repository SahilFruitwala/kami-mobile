import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { normalizeUrl, saveLink } from '@/lib/library-actions';

import { ThemedText } from './themed-text';
import { Button } from './ui';

/** First http(s) link in shared text ("Look at this https://…"), or the text itself if it is a bare domain. */
export function findUrl(text: string | null | undefined): string | null {
  if (!text) return null;
  const hit = /https?:\/\/[^\s<>"']+/i.exec(text)?.[0];
  return normalizeUrl(hit ?? text.trim());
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
      router.replace({ pathname: '/article/[id]', params: { id: res.id } });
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
