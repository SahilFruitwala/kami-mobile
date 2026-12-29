import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui';
import { HighlightSwatches, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { LocalItem } from '@/lib/db/items';
import { readingMarkdown } from '@/lib/reading-markdown';

type Props = {
  item: LocalItem;
  /** Scroll the page to this highlight. */
  onJump: (id: string) => void;
  onBack: () => void;
};

/** This article's highlights with their notes. Tapping one goes to it in the text, where it can be edited. */
export function HighlightList({ item, onJump, onBack }: Props) {
  const theme = useTheme();
  // Said on the button: a toast would be hidden behind the sheet.
  const [copied, setCopied] = useState<'yes' | 'failed' | null>(null);
  const copyAll = () =>
    Clipboard.setStringAsync(readingMarkdown(item)).then(
      () => setCopied('yes'),
      () => setCopied('failed'),
    );

  return (
    <>
      <Button label="Back to details" kind="plain" icon="chevron-back" onPress={onBack} />
      {item.highlights.length ? null : <ThemedText themeColor="textSecondary">Select a passage to highlight it.</ThemedText>}
      {item.highlights.map((h) => (
        <Pressable
          key={h.id}
          accessibilityRole="button"
          accessibilityHint="Goes to this highlight in the article"
          onPress={() => onJump(h.id)}
          style={({ pressed }) => [styles.row, { backgroundColor: pressed ? theme.backgroundSelected : theme.backgroundElement }]}>
          <View style={[styles.ink, { backgroundColor: HighlightSwatches[h.color] }]} />
          <View style={styles.text}>
            <ThemedText numberOfLines={6} style={styles.quote}>
              {h.text}
            </ThemedText>
            {h.note ? (
              <ThemedText type="small" themeColor="textSecondary">
                {h.note}
              </ThemedText>
            ) : null}
          </View>
        </Pressable>
      ))}
      {item.highlights.length ? (
        <Button
          label={copied === 'yes' ? 'Copied' : copied === 'failed' ? 'Could not copy. Try again' : 'Copy all as Markdown'}
          kind="plain"
          icon={copied === 'yes' ? 'checkmark' : 'copy-outline'}
          onPress={() => void copyAll()}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: Spacing.three, minHeight: 44, padding: Spacing.three, borderRadius: Radius.lg, borderCurve: 'continuous' },
  ink: { width: 4, borderRadius: 2 },
  text: { flex: 1, gap: Spacing.one },
  quote: { fontStyle: 'italic' },
});
