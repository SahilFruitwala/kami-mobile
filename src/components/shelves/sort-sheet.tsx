import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Sheet } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { ShelfTab } from '@/lib/api/types';
import { shelfSorts, type ShelfSort } from '@/lib/shelves';

const SORTS: Record<ShelfSort, { label: string; hint: string }> = {
  status: { label: 'Status', hint: 'Grouped by status, newest first' },
  title: { label: 'Title', hint: 'A to Z' },
  year: { label: 'Year', hint: 'Newest first, no year last' },
  added: { label: 'Added', hint: 'Last added first' },
};

export const sortLabel = (sort: ShelfSort) => SORTS[sort].label.toLowerCase();

type Props = { visible: boolean; onClose: () => void; tab: ShelfTab; sort: ShelfSort; onPick: (sort: ShelfSort) => void };

/** The order a shelf is shown in (web "Arrange by"). */
export function SortSheet({ visible, onClose, tab, sort, onPick }: Props) {
  const theme = useTheme();
  return (
    <Sheet visible={visible} onClose={onClose} title="Arrange by">
      <View accessibilityRole="radiogroup">
        {shelfSorts(tab).map((s) => (
          <Pressable
            key={s}
            accessibilityRole="radio"
            accessibilityState={{ checked: s === sort }}
            onPress={() => onPick(s)}
            style={({ pressed }) => [styles.row, { opacity: pressed ? 0.6 : 1 }]}>
            <View style={styles.text}>
              <ThemedText>{SORTS[s].label}</ThemedText>
              <ThemedText type="caption" themeColor="textSecondary">
                {SORTS[s].hint}
              </ThemedText>
            </View>
            {s === sort ? <Ionicons name="checkmark" size={20} color={theme.accent} /> : null}
          </Pressable>
        ))}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  text: { flex: 1 },
});
