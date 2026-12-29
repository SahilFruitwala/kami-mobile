import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { IconButton, Sheet } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import type { LibraryFilters } from '@/hooks/use-library-filters';
import { useTheme } from '@/hooks/use-theme';
import type { Folder } from '@/lib/api/types';
import { DEFAULT_SORT, SORTS, sortLabel, type LibrarySort } from '@/lib/filter-library';

/** Opens the sort orders; tinted while the list is not newest first. */
export function SortButton({ sort, onSort }: { sort: LibrarySort; onSort: (sort: LibrarySort) => void }) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <>
      <IconButton name="swap-vertical-outline" label={`Sort by: ${sortLabel(sort)}`} active={sort !== DEFAULT_SORT} onPress={() => setOpen(true)} />
      <Sheet visible={open} onClose={() => setOpen(false)} title="Sort by">
        <View accessibilityRole="radiogroup">
          {SORTS.map((s) => {
            const on = s.id === sort;
            return (
              <Pressable
                key={s.id}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                onPress={() => {
                  onSort(s.id);
                  setOpen(false);
                }}
                style={({ pressed }) => [styles.option, pressed && styles.pressed]}>
                <ThemedText type={on ? 'smallBold' : 'small'} style={styles.flex}>
                  {s.label}
                </ThemedText>
                {on ? <Ionicons name="checkmark" size={20} color={theme.accent} /> : null}
              </Pressable>
            );
          })}
        </View>
      </Sheet>
    </>
  );
}

type ActiveFiltersProps = { filters: LibraryFilters; folders: readonly Folder[] | undefined; onReset: () => void };

/** Says which sort and filters are on, with one tap to clear them. Nothing when the list is plain. */
export function ActiveFilters({ filters, folders, onReset }: ActiveFiltersProps) {
  const theme = useTheme();
  const { sort, favoritesOnly, folder, tag, untagged } = filters;
  const on = [
    sort !== DEFAULT_SORT && sortLabel(sort),
    favoritesOnly && 'Favorites',
    folder === 'none' ? 'Unfiled' : folder !== 'all' && (folders?.find((f) => f.id === folder)?.name ?? 'Folder'),
    tag && `#${tag}`,
    untagged && 'Unsorted',
  ].filter(Boolean);
  if (!on.length) return null;
  return (
    <View style={styles.active}>
      <Ionicons name="funnel" size={14} color={theme.accent} />
      <ThemedText type="small" themeColor="textSecondary" numberOfLines={1} style={styles.flex}>
        {on.join(' · ')}
      </ThemedText>
      <Pressable accessibilityRole="button" accessibilityLabel="Reset sort and filters" onPress={onReset} style={({ pressed }) => [styles.reset, pressed && styles.pressed]}>
        <ThemedText type="smallBold" style={{ color: theme.accent }}>
          Reset
        </ThemedText>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pressed: { opacity: 0.5 },
  option: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: 48 },
  active: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingLeft: Spacing.three },
  reset: { minHeight: 44, justifyContent: 'center', paddingHorizontal: Spacing.three },
});
