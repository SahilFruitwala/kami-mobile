import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { GoalForm } from '@/components/compass/forms';
import { Card, DayStrip, PaceBar, habitSub, useGoalColor } from '@/components/compass/parts';
import { useHabitSheets } from '@/components/compass/use-habit-sheets';
import { RequireServer } from '@/components/require-server';
import { ThemedText } from '@/components/themed-text';
import { Button, Empty } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useCompass, useCompassActions, useLogHabit } from '@/hooks/use-compass';
import { useTheme } from '@/hooks/use-theme';
import { describeError } from '@/lib/api/errors';
import { shortDay } from '@/lib/compass/dates';
import { pct } from '@/lib/compass/format';

export default function GoalScreen() {
  return (
    <RequireServer what="Goals">
      <Goal />
    </RequireServer>
  );
}

function Goal() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const theme = useTheme();
  const { model, isPending, error, refetch, isRefetching } = useCompass();
  const { setMilestone, dropGoal } = useCompassActions();
  const log = useLogHabit();
  const sheets = useHabitSheets(model);
  const [editing, setEditing] = useState(false);

  const view = model?.goals.find((g) => g.goal.id === id);
  const color = useGoalColor(view?.goal.color);

  if (error && !model) {
    return (
      <View style={styles.failed}>
        <Empty icon="alert-circle-outline" title="Couldn't load this goal" hint={describeError(error)} />
        <Button label="Try again" onPress={() => void refetch()} disabled={isRefetching} />
      </View>
    );
  }
  if (!model || !view) {
    return <Empty icon={isPending ? 'hourglass-outline' : 'flag-outline'} title={isPending ? 'Loading…' : 'Goal not found'} hint={isPending ? undefined : 'It may have been dropped.'} />;
  }

  const confirmDrop = () =>
    Alert.alert('Drop this goal?', 'It leaves this quarter and its habits are archived. Their history stays.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Drop', style: 'destructive', onPress: () => dropGoal.mutate(view.goal.id, { onSuccess: () => router.back() }) },
    ]);

  return (
    <ScrollView contentContainerStyle={styles.content} style={{ backgroundColor: theme.background }}>
      <View style={styles.gap}>
        <ThemedText type="title">{view.goal.name}</ThemedText>
        {view.goal.why ? <ThemedText type="serif" themeColor="textSecondary">{view.goal.why}</ThemedText> : null}
        {view.progress !== null ? (
          <>
            <PaceBar progress={view.progress} elapsed={model.elapsed} color={color} />
            <ThemedText type="caption" themeColor="textSecondary">
              {pct(view.progress)} done · {pct(model.elapsed)} of the quarter gone · {view.onPace ? 'on track' : 'behind pace'}
            </ThemedText>
          </>
        ) : null}
        <ThemedText type="caption" themeColor="textSecondary">
          {view.consistency === null ? 'Habits count after the first full week' : `${pct(view.consistency)} of weekly habit targets hit`}
          {view.weekTarget ? ` · ${view.weekDone}/${view.weekTarget} check-ins this week` : ''}
        </ThemedText>
      </View>

      <View style={styles.gap}>
        <ThemedText type="heading">Milestones</ThemedText>
        {view.goal.milestones.length ? (
          view.goal.milestones.map((m) => (
            <Pressable
              key={m.id}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: m.done }}
              onPress={() => setMilestone.mutate({ id: m.id, done: !m.done })}
              style={[styles.milestone, { borderBottomColor: theme.border }]}>
              <Ionicons name={m.done ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={m.done ? color : theme.textSecondary} />
              <View style={{ flex: 1 }}>
                <ThemedText style={m.done ? { opacity: 0.55, textDecorationLine: 'line-through' } : undefined}>{m.title}</ThemedText>
                <ThemedText type="caption" themeColor="textSecondary">
                  {m.weight === 'S' ? 'Small' : m.weight === 'L' ? 'Large' : 'Medium'}
                  {m.dueOn ? ` · due ${shortDay(m.dueOn)}` : ' · no date'}
                  {view.next?.id === m.id ? ' · next up' : ''}
                </ThemedText>
              </View>
            </Pressable>
          ))
        ) : (
          <ThemedText themeColor="textSecondary">No milestones. Edit the goal to add some.</ThemedText>
        )}
      </View>

      <View style={styles.gap}>
        <ThemedText type="heading">Habits</ThemedText>
        {view.habits.map((h) => (
          <Card key={h.habit.id}>
            <ThemedText numberOfLines={1} onPress={() => sheets.openHabit(h.habit.id)}>
              {h.habit.name}
            </ThemedText>
            <ThemedText type="caption" themeColor="textSecondary">
              {habitSub(h)}
            </ThemedText>
            <DayStrip
              days={h.days}
              color={color}
              onPick={(d) => (h.habit.kind === 'count' ? sheets.openHabit(h.habit.id) : log.mutate({ habitId: h.habit.id, day: d.day, value: d.met ? 0 : 1 }))}
            />
          </Card>
        ))}
        <Button label="Add a habit to this goal" kind="plain" icon="add" onPress={() => sheets.newHabit(view.goal.id)} />
      </View>

      <Button label="Edit goal" kind="plain" icon="create-outline" onPress={() => setEditing(true)} />
      <Button label="Drop goal" kind="danger" onPress={confirmDrop} />

      {sheets.element}
      <GoalForm visible={editing} editing={view.goal} onClose={() => setEditing(false)} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.three, gap: Spacing.four },
  gap: { gap: Spacing.two },
  failed: { flex: 1, padding: Spacing.three },
  milestone: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, paddingVertical: Spacing.two, borderBottomWidth: StyleSheet.hairlineWidth },
});
