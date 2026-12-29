import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { useGoalColor } from '@/components/compass/parts';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useCompass, useLogHabit } from '@/hooks/use-compass';
import { useTheme } from '@/hooks/use-theme';
import { amount } from '@/lib/compass/format';
import type { HabitView } from '@/lib/compass/model';
import { tapValue, todayStrip, todaySub } from '@/lib/compass/summary';

/** Today's habits in one row: tick them off without leaving the Library. Nothing until there is a habit. */
export function TodayHabits() {
  const { model } = useCompass();
  const log = useLogHabit();
  const strip = todayStrip(model);
  if (!model || !strip) return null;
  const { items, done } = strip;

  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={items.length ? `Today's habits, ${done} of ${items.length} done. Open Compass` : "Today's habits. Nothing due today. Open Compass"}
        onPress={() => router.navigate('/compass')}
        style={({ pressed }) => [styles.title, pressed && styles.pressed]}>
        <ThemedText type="smallBold">Habits</ThemedText>
        <ThemedText type="caption" themeColor="textSecondary">
          {items.length ? `${done}/${items.length}` : 'Nothing due today.'}
        </ThemedText>
      </Pressable>
      {items.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.pills}>
          {items.map((v) => (
            <Pill key={v.habit.id} view={v} onPress={() => log.mutate({ habitId: v.habit.id, day: model.today, value: tapValue(v) })} />
          ))}
        </ScrollView>
      ) : null}
    </View>
  );
}

function Pill({ view, onPress }: { view: HabitView; onPress: () => void }) {
  const theme = useTheme();
  const color = useGoalColor(view.goal?.color);
  const { habit, metToday } = view;
  const progress = habit.kind === 'count' ? `${amount(view.value, null)} of ${amount(habit.target ?? 1, habit.unit)}` : null;
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: metToday }}
      accessibilityLabel={[habit.name, progress, todaySub(view)].filter(Boolean).join(', ')}
      onPress={onPress}
      style={({ pressed }) => [styles.pill, { backgroundColor: theme.backgroundElement, borderColor: theme.border }, pressed && styles.pressed]}>
      <Ionicons name={metToday ? 'checkmark-circle' : 'ellipse-outline'} size={20} color={color} />
      <ThemedText type="small" themeColor={metToday ? 'textSecondary' : 'text'} numberOfLines={1} style={styles.name}>
        {habit.name}
      </ThemedText>
      {progress && !metToday ? (
        <ThemedText type="caption" themeColor="textSecondary">
          {progress}
        </ThemedText>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, paddingLeft: Spacing.three, paddingBottom: Spacing.two },
  title: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: 44 },
  pressed: { opacity: 0.6 },
  pills: { gap: Spacing.two, paddingRight: Spacing.three },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    minHeight: 44,
    paddingLeft: Spacing.two,
    paddingRight: Spacing.three,
    borderRadius: Radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  name: { maxWidth: 180 },
});
