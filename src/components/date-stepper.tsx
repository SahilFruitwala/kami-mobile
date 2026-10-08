import { StyleSheet, View } from 'react-native';

import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { addDays, formatDay, MAX_TRIP_DAYS, todayIso } from '@/lib/trip-days';

import { ThemedText } from './themed-text';
import { Chip, IconButton } from './ui';

/** Pick a calendar date by stepping days / weeks; `null` means "no date yet". */
export function DateStepper({ value, onChange, label }: { value: string | null; onChange: (v: string | null) => void; label: string }) {
  const theme = useTheme();
  if (!value) {
    return (
      <View style={styles.row}>
        <ThemedText themeColor="textSecondary" style={styles.flex}>
          {label}: not set
        </ThemedText>
        <Chip label="Set a date" onPress={() => onChange(todayIso())} />
      </View>
    );
  }
  const year = value.slice(0, 4);
  return (
    <View style={[styles.box, { borderColor: theme.border, backgroundColor: theme.backgroundElement }]}>
      <ThemedText type="caption" themeColor="textSecondary">
        {label.toUpperCase()}
      </ThemedText>
      <View style={styles.row}>
        <IconButton name="play-back-outline" label="A week earlier" onPress={() => onChange(addDays(value, -7))} />
        <IconButton name="chevron-back" label="A day earlier" onPress={() => onChange(addDays(value, -1))} />
        <ThemedText type="smallBold" style={styles.date} accessibilityLiveRegion="polite">
          {formatDay(value)} {year}
        </ThemedText>
        <IconButton name="chevron-forward" label="A day later" onPress={() => onChange(addDays(value, 1))} />
        <IconButton name="play-forward-outline" label="A week later" onPress={() => onChange(addDays(value, 7))} />
      </View>
      <Chip label="Clear date" onPress={() => onChange(null)} />
    </View>
  );
}

/** Trip length, 1–30 days. */
export function DayCount({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <View style={styles.row}>
      <ThemedText style={styles.flex}>
        {value} {value === 1 ? 'day' : 'days'}
      </ThemedText>
      <Chip label="−" onPress={() => onChange(Math.max(1, value - 1))} />
      <Chip label="+" onPress={() => onChange(Math.min(MAX_TRIP_DAYS, value + 1))} />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  box: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, padding: Spacing.three, gap: Spacing.two, alignItems: 'flex-start' },
  date: { flex: 1, textAlign: 'center' },
});
