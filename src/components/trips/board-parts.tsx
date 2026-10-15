import { Ionicons } from '@expo/vector-icons';
import * as WebBrowser from 'expo-web-browser';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/** A caption label over a form control. */
export function Labelled({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={boardStyles.stackTight}>
      <ThemedText type="caption" themeColor="textSecondary">
        {label.toUpperCase()}
      </ThemedText>
      {children}
    </View>
  );
}

/** A tappable hostname for a hotel or plan link. */
export function SourceLink({ url }: { url: string }) {
  const theme = useTheme();
  let host = url;
  try {
    host = new URL(url).hostname.replace(/^www\./, '');
  } catch {
    // validated server-side; show it raw
  }
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => /^https?:\/\//i.test(url) && WebBrowser.openBrowserAsync(url)}
      style={[boardStyles.row, boardStyles.flex]}
      hitSlop={6}>
      <Ionicons name="open-outline" size={13} color={theme.accent} />
      <ThemedText type="caption" style={{ color: theme.accent }} numberOfLines={1}>
        {host}
      </ThemedText>
    </Pressable>
  );
}

export const boardStyles = StyleSheet.create({
  flex: { flex: 1 },
  normal: { fontWeight: '400' },
  stack: { gap: Spacing.three },
  stackTight: { gap: Spacing.one },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  area: { minHeight: 80, textAlignVertical: 'top' },
});
