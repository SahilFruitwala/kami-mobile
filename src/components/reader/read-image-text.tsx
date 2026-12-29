import { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { create } from 'zustand';

import { ThemedText } from '@/components/themed-text';
import { showToast } from '@/components/toast';
import { Button } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { canReadImages, UNREAD_IMAGES_NOTE } from '@/lib/image-text';
import { ImageTextUnsupported, imageTextError, imageTextMessage, readImageText } from '@/lib/image-text-actions';
import { serverReady } from '@/lib/server-ready';

type State = {
  /** Articles being read. Kept here, because it goes on when the sheet is closed. */
  busy: Record<string, boolean>;
  /** How the last go ended, for the article whose sheet is open. */
  ended: { id: string; message: string } | null;
  unsupported: boolean;
};
const useReading = create<State>(() => ({ busy: {}, ended: null, unsupported: false }));

/** The article whose sheet is open: a toast would be hidden behind it, so it shows the outcome itself. */
let openFor: string | null = null;

async function read(id: string) {
  if (useReading.getState().busy[id]) return;
  const setBusy = (value: boolean) => useReading.setState((s) => ({ busy: { ...s.busy, [id]: value } }));
  useReading.setState({ ended: null });
  setBusy(true);
  let message: string;
  try {
    message = imageTextMessage(await readImageText(id));
  } catch (e) {
    if (e instanceof ImageTextUnsupported) useReading.setState({ unsupported: true });
    message = imageTextError(e);
  }
  setBusy(false);
  if (openFor === id) useReading.setState({ ended: { id, message } });
  else showToast(message);
}

/** Offered while an article has images still waiting to be read. */
export function ReadImageText({ id, contentHtml }: { id: string; contentHtml: string }) {
  const theme = useTheme();
  const busy = useReading((s) => !!s.busy[id]);
  const message = useReading((s) => (s.ended?.id === id ? s.ended.message : null));
  const unsupported = useReading((s) => s.unsupported);

  useEffect(() => {
    openFor = id;
    return () => {
      openFor = null;
      useReading.setState({ ended: null });
    };
  }, [id]);

  const offer = serverReady && !unsupported && canReadImages(contentHtml);
  if (!offer && !busy && !message) return null;
  const started = contentHtml.includes(UNREAD_IMAGES_NOTE);

  return (
    <View style={styles.root}>
      {busy ? (
        <View style={styles.busy} accessibilityLiveRegion="polite">
          <ActivityIndicator size="small" color={theme.textSecondary} />
          <ThemedText type="small" themeColor="textSecondary" style={styles.text}>
            Reading images… This can take about 30 seconds. You can close this and keep reading.
          </ThemedText>
        </View>
      ) : offer ? (
        <Button
          label={started ? 'Read remaining images' : 'Read text from images'}
          kind="plain"
          icon="scan-outline"
          onPress={() => void read(id)}
        />
      ) : null}
      {message ? (
        <ThemedText type="small" themeColor="textSecondary" accessibilityLiveRegion="polite">
          {message}
        </ThemedText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: Spacing.two },
  busy: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: 44 },
  text: { flex: 1 },
});
