import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import type { IconName } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { ItemSummary } from '@/lib/db/items';
import { formatMinutes } from '@/lib/format';

/**
 * One article of a collection. Normally tap to read, with a button to take it out; while reordering, buttons
 * move it. Screen readers get the moves as actions on the row at any time.
 */
export function CollectionRow({
  item,
  index,
  count,
  reordering,
  onMove,
  onRemove,
}: {
  /** Null while its row is still on its way. */
  item: ItemSummary | null;
  index: number;
  count: number;
  reordering: boolean;
  onMove: (item: ItemSummary, to: number) => void;
  onRemove: (item: ItemSummary) => void;
}) {
  const theme = useTheme();
  const first = index === 0;
  const last = index === count - 1;
  const number = (
    <ThemedText type="serif" themeColor="textSecondary" style={styles.number} accessible={false}>
      {index + 1}
    </ThemedText>
  );

  if (!item) {
    return (
      <View style={[styles.row, { borderBottomColor: theme.border }]} accessible accessibilityLabel="Loading an article">
        <View style={styles.main}>
          {number}
          <View style={[styles.bar, { backgroundColor: theme.backgroundElement }]} />
        </View>
      </View>
    );
  }

  const actions = {
    top: () => onMove(item, 0),
    up: () => onMove(item, index - 1),
    down: () => onMove(item, index + 1),
    remove: () => onRemove(item),
  };

  return (
    <View style={[styles.row, { borderBottomColor: theme.border }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityActions={[
          ...(first ? [] : [{ name: 'up', label: 'Move up' }, { name: 'top', label: 'Move to top' }]),
          ...(last ? [] : [{ name: 'down', label: 'Move down' }]),
          { name: 'remove', label: 'Take out of this collection' },
        ]}
        onAccessibilityAction={(e) => actions[e.nativeEvent.actionName as keyof typeof actions]?.()}
        onPress={() => router.push({ pathname: '/article/[id]', params: { id: item.id } })}
        style={({ pressed }) => [styles.main, pressed && { opacity: 0.6 }]}>
        {number}
        <View style={styles.text}>
          <ThemedText type="serif" numberOfLines={2} themeColor={item.archived ? 'textSecondary' : 'text'}>
            {item.title}
          </ThemedText>
          <ThemedText type="caption" themeColor="textSecondary" numberOfLines={1}>
            {[item.archived ? 'Read' : '', item.author || item.siteName, formatMinutes(item.readingMinutes)].filter(Boolean).join(' · ')}
          </ThemedText>
        </View>
      </Pressable>
      {reordering ? (
        <>
          <Control icon="play-skip-forward-outline" turned label={`Move ${item.title} to the top`} disabled={first} onPress={actions.top} />
          <Control icon="arrow-up" label={`Move ${item.title} up`} disabled={first} onPress={actions.up} />
          <Control icon="arrow-down" label={`Move ${item.title} down`} disabled={last} onPress={actions.down} />
        </>
      ) : (
        <Control icon="close" label={`Take ${item.title} out of this collection`} onPress={actions.remove} />
      )}
    </View>
  );
}

function Control({ icon, label, disabled, turned, onPress }: { icon: IconName; label: string; disabled?: boolean; turned?: boolean; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.control, { opacity: disabled ? 0.3 : pressed ? 0.5 : 1 }]}>
      <Ionicons name={icon} size={20} color={theme.textSecondary} style={turned && styles.turned} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', paddingRight: Spacing.one, borderBottomWidth: StyleSheet.hairlineWidth },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: 56, paddingLeft: Spacing.three, paddingVertical: Spacing.two },
  number: { minWidth: 24, textAlign: 'center' },
  text: { flex: 1, gap: Spacing.half },
  bar: { height: 14, width: '60%', borderRadius: 7 },
  control: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  turned: { transform: [{ rotate: '-90deg' }] },
});
