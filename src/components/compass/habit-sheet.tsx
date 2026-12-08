import { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';

import { DayStrip, useGoalColor } from '@/components/compass/parts';
import { ThemedText } from '@/components/themed-text';
import { Button, Field, Sheet } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useCompassActions, useLogHabit } from '@/hooks/use-compass';
import { daysBetween } from '@/lib/compass/dates';
import { amount, currentRule, pct, scheduleLabel, shortDay } from '@/lib/compass/format';
import type { DayCell, HabitView } from '@/lib/compass/model';

type Props = { view: HabitView | null; today: string; onClose: () => void; onEdit: (v: HabitView) => void };

/** One habit: this week and earlier weeks to fill in, streak and passes, and its actions. */
export function HabitSheet({ view, today, onClose, onEdit }: Props) {
  return (
    <Sheet visible={view != null} onClose={onClose} title={view?.habit.name ?? ''}>
      {view ? <Body view={view} today={today} onClose={onClose} onEdit={onEdit} /> : null}
    </Sheet>
  );
}

function Body({ view, today, onClose, onEdit }: { view: HabitView; today: string; onClose: () => void; onEdit: (v: HabitView) => void }) {
  const { habit } = view;
  const color = useGoalColor(view.goal?.color);
  const log = useLogHabit();
  const { updateHabit, deleteHabit } = useCompassActions();
  const counted = habit.kind === 'count';
  const [picked, setPicked] = useState<string>(today);
  const [text, setText] = useState('');

  const cells = new Map<string, DayCell>();
  for (const d of view.days) cells.set(d.day, d);
  for (const h of view.history) for (const d of h.days) cells.set(d.day, d);
  const pickedCell = cells.get(picked);

  const pick = (d: DayCell) => {
    if (counted) {
      setPicked(d.day);
      setText('');
    } else log.mutate({ habitId: habit.id, day: d.day, value: d.met ? 0 : 1 });
  };

  const saveAmount = () => {
    const value = Number(text.replace(',', '.'));
    if (!Number.isFinite(value) || value < 0) return Alert.alert('Enter an amount', 'Use a number, or 0 to clear the day.');
    log.mutate({ habitId: habit.id, day: picked, value });
    setText('');
  };

  const canDelete = daysBetween(habit.addedOn, today) < 7;
  const confirmRemove = () =>
    Alert.alert(canDelete ? 'Delete this habit?' : 'Archive this habit?', canDelete ? 'It was added this week, so it can be removed entirely.' : 'It leaves your list; its history stays.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: canDelete ? 'Delete' : 'Archive',
        style: 'destructive',
        onPress: () => {
          const done = () => onClose();
          if (canDelete) deleteHabit.mutate(habit.id, { onSuccess: done });
          else updateHabit.mutate({ id: habit.id, patch: { archived: true } }, { onSuccess: done });
        },
      },
    ]);

  return (
    <View style={styles.stack}>
      <ThemedText type="caption" themeColor="textSecondary">
        {[view.goal?.name ?? 'Ongoing', scheduleLabel(currentRule(habit)), counted ? `${amount(habit.target ?? 0, habit.unit)} a day` : null].filter(Boolean).join(' · ')}
      </ThemedText>

      <DayStrip days={view.days} color={color} selected={counted ? picked : null} onPick={pick} />

      {counted ? (
        <View style={styles.amountRow}>
          <View style={{ flex: 1 }}>
            <Field
              keyboardType="decimal-pad"
              placeholder={`${shortDay(picked)}: ${amount(pickedCell ? (pickedCell.met ? (habit.target ?? 1) : 0) : 0, habit.unit)} — enter amount`}
              value={text}
              onChangeText={setText}
              onSubmitEditing={saveAmount}
            />
          </View>
          <Button label="Save" onPress={saveAmount} disabled={!text.trim()} />
        </View>
      ) : null}

      <View style={styles.stats}>
        <Stat label="Streak" value={`${view.streak.current}`} />
        <Stat label="Best" value={`${view.streak.best}`} />
        <Stat label="Passes left" value={`${view.streak.passesLeft}/${view.streak.passesTotal}`} />
        <Stat label="Consistency" value={pct(view.consistency)} />
      </View>

      {view.history.length ? (
        <View style={styles.stack}>
          <ThemedText type="smallBold">Earlier weeks</ThemedText>
          {view.history.map((h) => (
            <View key={h.week} style={styles.stack}>
              <ThemedText type="caption" themeColor="textSecondary">
                Week of {shortDay(h.week)}
              </ThemedText>
              <DayStrip days={h.days} color={color} selected={counted ? picked : null} onPick={pick} />
            </View>
          ))}
        </View>
      ) : null}

      <Button label="Edit" kind="plain" icon="create-outline" onPress={() => onEdit(view)} />
      <Button
        label={view.paused ? 'Resume' : 'Pause'}
        kind="plain"
        icon={view.paused ? 'play-outline' : 'pause-outline'}
        onPress={() => updateHabit.mutate({ id: habit.id, patch: { paused: !view.paused } }, { onSuccess: onClose })}
      />
      <Button label={canDelete ? 'Delete habit' : 'Archive habit'} kind="danger" onPress={confirmRemove} />
    </View>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <ThemedText type="heading">{value}</ThemedText>
      <ThemedText type="caption" themeColor="textSecondary">
        {label}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: Spacing.two },
  amountRow: { flexDirection: 'row', gap: Spacing.two, alignItems: 'center' },
  stats: { flexDirection: 'row', justifyContent: 'space-between' },
  stat: { alignItems: 'center', flex: 1 },
});
