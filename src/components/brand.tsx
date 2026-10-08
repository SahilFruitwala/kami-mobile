import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';

import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

import { ThemedText } from './themed-text';

/** The KAMI mark: an ink tile with a bookmark, as on the web app. */
export function BrandMark({ size = 32, label = true }: { size?: number; label?: boolean }) {
  const theme = useTheme();
  return (
    <View style={styles.row} accessibilityRole="header" accessibilityLabel="KAMI">
      <View style={[styles.tile, { width: size, height: size, borderRadius: size * 0.25, backgroundColor: theme.text }]}>
        <Ionicons name="bookmarks" size={size * 0.5} color={theme.background} />
      </View>
      {label ? <ThemedText type="smallBold" style={styles.word}>KAMI</ThemedText> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  tile: { alignItems: 'center', justifyContent: 'center' },
  word: { letterSpacing: 1 },
});
