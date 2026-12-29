import { useRef } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Sheet } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { tocDepth, type TocEntry } from '@/lib/reader-toc';

type Props = {
  visible: boolean;
  entries: TocEntry[];
  /** Id of the section being read. */
  active: string | null;
  percent: number;
  onJump: (id: string) => void;
  onClose: () => void;
};

/** The article's headings. Opens at the current section; tapping one scrolls the page to it. */
export function ContentsSheet({ visible, entries, active, percent, onJump, onClose }: Props) {
  const theme = useTheme();
  const { height } = useWindowDimensions();
  const list = useRef<ScrollView>(null);
  // The list scrolls by itself (inside the sheet's own scroll view) so it can open at the current section.
  const listHeight = height * 0.55;
  return (
    <Sheet visible={visible} onClose={onClose} title="Contents">
      <ThemedText type="small" themeColor="textSecondary">
        {percent}% read
      </ThemedText>
      <ScrollView ref={list} nestedScrollEnabled bounces={false} style={{ maxHeight: listHeight }}>
        {entries.map((entry) => {
          const current = entry.id === active;
          return (
            <Pressable
              key={entry.id}
              accessibilityRole="button"
              accessibilityState={{ selected: current }}
              onLayout={
                current ? (e) => list.current?.scrollTo({ y: Math.max(0, e.nativeEvent.layout.y - listHeight / 2), animated: false }) : undefined
              }
              onPress={() => {
                onJump(entry.id);
                onClose();
              }}
              style={({ pressed }) => [
                styles.row,
                { paddingLeft: Spacing.two + tocDepth(entries, entry) * Spacing.three, opacity: pressed ? 0.6 : 1 },
                current && { backgroundColor: theme.backgroundSelected },
              ]}>
              <ThemedText style={[styles.text, current && styles.current]}>{entry.text}</ThemedText>
              {current ? (
                <ThemedText type="caption" themeColor="textSecondary">
                  Reading
                </ThemedText>
              ) : null}
            </Pressable>
          );
        })}
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    minHeight: 44,
    paddingVertical: Spacing.two,
    paddingRight: Spacing.two,
    borderRadius: Radius.lg,
  },
  text: { flex: 1 },
  current: { fontWeight: '600' },
});
