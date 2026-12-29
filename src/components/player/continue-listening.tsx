import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useItem } from '@/hooks/use-library';
import { useTheme } from '@/hooks/use-theme';
import { resumeArticle, trackOf, useNarrationStore } from '@/lib/narration/player';

/** "Continue listening · Title": carries on with the unfinished article last listened to on this device. */
export function ContinueListening() {
  const last = useNarrationStore((s) => s.last);
  const loaded = useNarrationStore((s) => s.articleId);
  return last && last !== loaded ? <Row key={last} id={last} /> : null;
}

function Row({ id }: { id: string }) {
  const theme = useTheme();
  const { data: item } = useItem(id);
  const [busy, setBusy] = useState(false);
  if (!item) return null;

  const resume = async () => {
    setBusy(true);
    if (!(await resumeArticle(trackOf(item)))) router.push({ pathname: '/article/[id]', params: { id } });
    setBusy(false);
  };

  return (
    <View style={styles.wrap}>
      <Pressable
        accessibilityRole="button"
        disabled={busy}
        onPress={() => void resume()}
        style={({ pressed }) => [
          styles.row,
          { backgroundColor: theme.backgroundElement, borderColor: theme.border, opacity: pressed || busy ? 0.6 : 1 },
        ]}>
        <Ionicons name="headset-outline" size={18} color={theme.accent} />
        <ThemedText type="small" numberOfLines={1} style={styles.flex}>
          Continue listening · <ThemedText type="smallBold">{item.title}</ThemedText>
        </ThemedText>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  wrap: { paddingHorizontal: Spacing.three, paddingBottom: Spacing.three },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    minHeight: 44,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
