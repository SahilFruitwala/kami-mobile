import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { inBounds, monthGrid, monthOf, monthTitle, openingMonth, shiftMonth, spokenDay, type DayBounds } from '@/lib/compass/calendar';
import { weekday, type IsoDay, type WeekStart } from '@/lib/compass/dates';
import { DAY_LETTERS } from '@/lib/compass/format';

/** The field that opens a `DayGrid` under it. */
export function DayButton({ label, text, open, disabled, onPress }: { /** Read out with the date. */ label: string; text: string; open: boolean; disabled?: boolean; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${text}`}
      accessibilityState={{ expanded: open, disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: theme.backgroundElement, borderColor: open ? theme.accent : theme.border, opacity: disabled ? 0.4 : pressed ? 0.7 : 1 },
      ]}>
      <Ionicons name="calendar-outline" size={18} color={theme.textSecondary} />
      <ThemedText type="small">{text}</ThemedText>
    </Pressable>
  );
}

type GridProps = { value: IsoDay | null; today: IsoDay; weekStart: WeekStart; bounds: DayBounds; onPick: (day: IsoDay) => void };

/**
 * A month to pick a day from. Drawn here rather than with a native picker, which works in device
 * time and draws nothing on the web: these days belong to the timezone saved in Compass.
 */
export function DayGrid({ value, today, weekStart, bounds, onPick }: GridProps) {
  const theme = useTheme();
  const [month, setMonth] = useState(() => openingMonth(value, today, bounds));
  const weeks = monthGrid(month, weekStart);
  // The second row is always a full week.
  const heads = weeks[1].map((d) => DAY_LETTERS[weekday(d!)]);

  return (
    <View style={[styles.grid, { borderColor: theme.border }]}>
      <View style={styles.head}>
        <Step icon="chevron-back" label="Previous month" disabled={month <= monthOf(bounds.min)} onPress={() => setMonth(shiftMonth(month, -1))} />
        <ThemedText type="smallBold" accessibilityRole="header" accessibilityLiveRegion="polite">
          {monthTitle(month)}
        </ThemedText>
        <Step icon="chevron-forward" label="Next month" disabled={month >= monthOf(bounds.max)} onPress={() => setMonth(shiftMonth(month, 1))} />
      </View>
      <View style={styles.week} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {heads.map((l, i) => (
          <ThemedText key={i} type="caption" themeColor="textSecondary" style={styles.letter}>
            {l}
          </ThemedText>
        ))}
      </View>
      {weeks.map((week, i) => (
        <View key={i} style={styles.week}>
          {week.map((day, j) => {
            if (!day) return <View key={j} style={styles.cell} />;
            const selected = day === value;
            const disabled = !inBounds(day, bounds);
            return (
              <Pressable
                key={j}
                accessibilityRole="button"
                accessibilityLabel={`${spokenDay(day)}${day === today ? ', today' : ''}`}
                accessibilityState={{ selected, disabled }}
                disabled={disabled}
                onPress={() => onPick(day)}
                style={({ pressed }) => [styles.cell, pressed && { opacity: 0.5 }]}>
                <View style={[styles.day, selected && { backgroundColor: theme.accent }, day === today && { borderColor: theme.accent, borderWidth: 1 }]}>
                  <ThemedText type="small" style={{ color: selected ? theme.onAccent : theme.text, opacity: disabled ? 0.3 : 1 }}>
                    {Number(day.slice(8, 10))}
                  </ThemedText>
                </View>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

function Step({ icon, label, disabled, onPress }: { icon: 'chevron-back' | 'chevron-forward'; label: string; disabled: boolean; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={({ pressed }) => [styles.step, { opacity: disabled ? 0.25 : pressed ? 0.5 : 1 }]}>
      <Ionicons name={icon} size={20} color={theme.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: 44, paddingHorizontal: 14, borderRadius: Radius.lg, borderWidth: StyleSheet.hairlineWidth },
  grid: { borderWidth: StyleSheet.hairlineWidth, borderRadius: Radius.lg, padding: Spacing.one },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  step: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  week: { flexDirection: 'row' },
  letter: { flex: 1, textAlign: 'center' },
  cell: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  day: { minWidth: 36, minHeight: 36, borderRadius: Radius.pill, alignItems: 'center', justifyContent: 'center' },
});
