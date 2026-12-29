import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, View, useColorScheme } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { GoalColor } from '@/lib/compass/colors';
import { shortDay, weekday } from '@/lib/compass/dates';
import type { DayCell, HabitView } from '@/lib/compass/model';
import { tapValue } from '@/lib/compass/summary';
import { DAY_LETTERS, amount, currentRule, goalHex, pct, scheduleLabel, stepFor } from '@/lib/compass/format';

/** The goal's colour for the current appearance (neutral for a habit with no goal). */
export function useGoalColor(color: GoalColor | null | undefined): string {
  return goalHex(color, useColorScheme() === 'dark' ? 'dark' : 'light');
}

/** One line under a habit's name: how often, and where its streak or week stands. */
export function habitSub(v: HabitView): string {
  const rule = currentRule(v.habit);
  const bits = [scheduleLabel(rule)];
  if (rule.rule === 'per_week') bits.push(`${v.thisWeek.done}/${v.thisWeek.target} this week`);
  if (v.streak.current > 1) bits.push(`${v.streak.current} streak`);
  return bits.join(' · ');
}

/** A progress bar with a tick for how much of the quarter has passed. */
export function PaceBar({ progress, elapsed, color }: { progress: number; elapsed: number; color: string }) {
  const theme = useTheme();
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={`${pct(progress)} done; ${pct(elapsed)} of the quarter has passed`}
      style={[styles.bar, { backgroundColor: theme.backgroundSelected }]}>
      <View style={{ width: `${Math.max(0, Math.min(1, progress)) * 100}%`, backgroundColor: color, height: '100%' }} />
      <View style={[styles.tick, { left: `${Math.max(0, Math.min(1, elapsed)) * 100}%`, backgroundColor: theme.text }]} />
    </View>
  );
}

/** Today's habit: a round tick on the left; a "+" for counted habits; the body opens the habit. */
export function CheckRow({ view, onLog, onOpen }: { view: HabitView; onLog: (value: number) => void; onOpen: () => void }) {
  const theme = useTheme();
  const color = useGoalColor(view.goal?.color);
  const { habit } = view;
  const counted = habit.kind === 'count';
  const done = view.metToday;

  return (
    <View style={[styles.row, { borderBottomColor: theme.border }]}>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: done }}
        accessibilityLabel={habit.name}
        hitSlop={8}
        onPress={() => onLog(tapValue(view))}
        style={[styles.circle, { borderColor: color, backgroundColor: done ? color : 'transparent' }]}>
        {done ? <Ionicons name="checkmark" size={16} color="#fff" /> : null}
      </Pressable>
      <Pressable style={styles.rowBody} onPress={onOpen} accessibilityRole="button">
        <ThemedText type="default" style={done ? { opacity: 0.55 } : undefined} numberOfLines={1}>
          {habit.name}
        </ThemedText>
        <ThemedText type="caption" themeColor="textSecondary" numberOfLines={1}>
          {counted ? `${amount(view.value, habit.unit)} of ${amount(habit.target ?? 0, habit.unit)} · ` : ''}
          {habitSub(view)}
        </ThemedText>
      </Pressable>
      {counted ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Take from ${habit.name}`}
          accessibilityState={{ disabled: view.value <= 0 }}
          disabled={view.value <= 0}
          hitSlop={6}
          onPress={() => onLog(Math.max(0, view.value - stepFor(habit)))}
          style={[styles.plus, { backgroundColor: theme.backgroundElement, opacity: view.value <= 0 ? 0.4 : 1 }]}>
          <Ionicons name="remove" size={18} color={theme.text} />
        </Pressable>
      ) : null}
      {counted ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Add to ${habit.name}`}
          hitSlop={6}
          onPress={() => onLog(view.value + stepFor(habit))}
          style={[styles.plus, { backgroundColor: theme.backgroundElement }]}>
          <Ionicons name="add" size={18} color={theme.text} />
        </Pressable>
      ) : null}
    </View>
  );
}

/** Seven days of a week as tappable dots (a day that can't be edited is inert). */
export function DayStrip({ days, color, selected, onPick }: { days: DayCell[]; color: string; selected?: string | null; onPick?: (d: DayCell) => void }) {
  const theme = useTheme();
  return (
    <View style={styles.strip}>
      {days.map((d) => {
        const off = !d.scheduled || !d.active || d.future;
        const tappable = !!onPick && d.editable && !d.future && d.active;
        return (
          <Pressable
            key={d.day}
            disabled={!tappable}
            accessibilityRole="button"
            accessibilityLabel={`${shortDay(d.day)}${d.met ? ', done' : ''}`}
            accessibilityState={{ selected: selected === d.day, disabled: !tappable }}
            onPress={() => onPick?.(d)}
            style={styles.cell}>
            <ThemedText type="caption" themeColor="textSecondary">
              {DAY_LETTERS[weekday(d.day)]}
            </ThemedText>
            <View
              style={[
                styles.dot,
                {
                  borderColor: d.isToday || selected === d.day ? theme.text : off ? theme.border : color,
                  backgroundColor: d.met ? color : 'transparent',
                  opacity: off && !d.met ? 0.45 : 1,
                },
              ]}
            />
          </Pressable>
        );
      })}
    </View>
  );
}

/** One bar per week of the quarter so far, darker where more of the target was hit. */
export function WeekStrip({ weeks, color, label }: { weeks: (number | null)[]; color: string; label: string }) {
  const theme = useTheme();
  const spoken = weeks.flatMap((r, i) => (r === null ? [] : [`week ${i + 1} ${pct(r)}`])).join(', ');
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={`${label}: ${spoken || 'nothing yet'}`} style={styles.weeks}>
      {weeks.map((r, i) => (
        <View key={i} style={[styles.week, { backgroundColor: theme.backgroundSelected }]}>
          {r !== null ? <View style={[styles.weekFill, { backgroundColor: color, opacity: 0.18 + r * 0.82 }]} /> : null}
        </View>
      ))}
    </View>
  );
}

export function Card({ children, onPress }: { children: React.ReactNode; onPress?: () => void }) {
  const theme = useTheme();
  const style = [styles.card, { backgroundColor: theme.backgroundElement, borderColor: theme.border }];
  return onPress ? (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [...style, pressed && { opacity: 0.7 }]}>
      {children}
    </Pressable>
  ) : (
    <View style={style}>{children}</View>
  );
}

const styles = StyleSheet.create({
  bar: { height: 6, borderRadius: 3, overflow: 'visible', justifyContent: 'center' },
  tick: { position: 'absolute', width: 2, height: 12, top: -3, borderRadius: 1, opacity: 0.6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, paddingVertical: Spacing.two + 2, borderBottomWidth: StyleSheet.hairlineWidth },
  rowBody: { flex: 1, gap: 2 },
  circle: { width: 28, height: 28, borderRadius: 14, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  plus: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  strip: { flexDirection: 'row', justifyContent: 'space-between' },
  cell: { alignItems: 'center', gap: 4, minWidth: 36, paddingVertical: 4 },
  dot: { width: 22, height: 22, borderRadius: 11, borderWidth: 2 },
  weeks: { flexDirection: 'row', gap: 3 },
  week: { flex: 1, height: 12, borderRadius: 3, overflow: 'hidden' },
  weekFill: { flex: 1 },
  card: { borderRadius: Radius.lg, borderWidth: StyleSheet.hairlineWidth, padding: Spacing.three, gap: Spacing.two },
});
