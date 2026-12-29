import { useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { GoalForm } from '@/components/compass/forms';
import { Card, CheckRow, DayStrip, PaceBar, WeekStrip, habitSub, useGoalColor } from '@/components/compass/parts';
import { RetroSheet, RhythmBanners, ReviewCard } from '@/components/compass/rhythm';
import { useHabitSheets } from '@/components/compass/use-habit-sheets';
import { RequireServer } from '@/components/require-server';
import { ThemedText } from '@/components/themed-text';
import { Button, Chip, ChipRow, Empty, IconButton, Notice, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { compassKeys, useCompass, useLogHabit } from '@/hooks/use-compass';
import { useTheme } from '@/hooks/use-theme';
import { describeError } from '@/lib/api/errors';
import { shortDay } from '@/lib/compass/dates';
import { pct } from '@/lib/compass/format';
import type { CompassModel, GoalView, HabitView } from '@/lib/compass/model';
import { longestStreak, weekByWeek } from '@/lib/compass/summary';

type Segment = 'today' | 'goals' | 'habits';
const MAX_GOALS = 8;

export default function CompassTab() {
  return (
    <RequireServer what="Goals and habits" title="Compass">
      <CompassScreen />
    </RequireServer>
  );
}

function CompassScreen() {
  const { model, data, isPending, error, refetch, isRefetching } = useCompass();
  const client = useQueryClient();
  const [segment, setSegment] = useState<Segment>('today');
  // "Weekly review" on the Library: a new value each tap, so it shows Today again whichever segment was left open.
  const { review } = useLocalSearchParams<{ review?: string }>();
  const [shownReview, setShownReview] = useState(review);
  if (review !== shownReview) {
    setShownReview(review);
    if (review) setSegment('today');
  }
  const [goalForm, setGoalForm] = useState(false);
  const [retro, setRetro] = useState(false);
  const sheets = useHabitSheets(model);

  const refresh = () => {
    void refetch();
    void client.invalidateQueries({ queryKey: compassKeys.reviewPack });
  };

  const add = () => (segment === 'goals' ? setGoalForm(true) : sheets.newHabit());

  return (
    <Screen title="Compass" right={
        model ? (
          <View style={styles.actions}>
            <IconButton name="calendar-outline" label="Year" onPress={() => router.push('/compass/year')} />
            <IconButton name="add" label={segment === 'goals' ? 'New goal' : 'New habit'} onPress={add} />
          </View>
        ) : null
      }>
      <ChipRow>
        <Chip label="Today" selected={segment === 'today'} onPress={() => setSegment('today')} />
        <Chip label="Goals" selected={segment === 'goals'} onPress={() => setSegment('goals')} />
        <Chip label="Habits" selected={segment === 'habits'} onPress={() => setSegment('habits')} />
      </ChipRow>
      {!model || !data ? (
        <>
          <Empty
            icon={error ? 'alert-circle-outline' : 'hourglass-outline'}
            title={error ? "Couldn't load Compass" : isPending ? 'Loading…' : 'Nothing here'}
            hint={error ? describeError(error) : undefined}
          />
          {error ? <Button label="Try again" onPress={refresh} disabled={isRefetching} style={styles.retry} /> : null}
        </>
      ) : (
        <ScrollView
          contentContainerStyle={styles.content}
          contentInsetAdjustmentBehavior="automatic"
          refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={refresh} />}>
          <ThemedText type="caption" themeColor="textSecondary">
            Week {model.weekNumber} of {model.weekCount} · {model.daysLeft} {model.daysLeft === 1 ? 'day' : 'days'} left in the quarter
          </ThemedText>
          <RhythmBanners rhythm={data.rhythm} onRetro={() => setRetro(true)} />
          {segment === 'today' ? <ReviewCard key={data.rhythm.reviewWeek ?? 'none'} rhythm={data.rhythm} model={model} onOpenHabit={sheets.openHabit} /> : null}
          {segment === 'today' ? <Today model={model} onOpen={sheets.openHabit} onNew={() => sheets.newHabit()} /> : null}
          {segment === 'goals' ? <Goals model={model} onNew={() => setGoalForm(true)} /> : null}
          {segment === 'habits' ? <Habits model={model} onOpen={sheets.openHabit} onNew={() => sheets.newHabit()} /> : null}
        </ScrollView>
      )}
      {sheets.element}
      {data ? <RetroSheet rhythm={data.rhythm} visible={retro} onClose={() => setRetro(false)} /> : null}
      <GoalForm visible={goalForm} editing={null} onClose={() => setGoalForm(false)} onCreated={(id) => router.push({ pathname: '/compass/goal/[id]', params: { id } })} />
    </Screen>
  );
}

/* ---------- Today ---------- */

function Today({ model, onOpen, onNew }: { model: CompassModel; onOpen: (id: string) => void; onNew: () => void }) {
  const log = useLogHabit();
  if (!model.habits.length) {
    return (
      <View style={styles.gap}>
        <Empty icon="checkmark-done-outline" title="No habits yet" hint="Add one to check in each day." />
        <Button label="Add a habit" onPress={onNew} />
      </View>
    );
  }
  const list = model.todayList;
  const done = list.filter((h) => h.metToday).length;
  const behind = model.goals.filter((g) => g.onPace === false);
  const note = model.passNotes[0];
  const footer = note
    ? `Used a pass on ${note.habit.name} yesterday · ${note.streak.passesLeft} left`
    : behind.length
      ? `${behind.map((g) => g.goal.name).join(', ')} ${behind.length === 1 ? 'is' : 'are'} behind pace`
      : model.goals.length
        ? 'Goals on track'
        : '';

  return (
    <View style={styles.gap}>
      <View style={styles.between}>
        <ThemedText type="heading">Today</ThemedText>
        <ThemedText type="smallBold" themeColor="textSecondary">
          {done}/{list.length}
        </ThemedText>
      </View>
      {list.length ? (
        <View>
          {list.map((v) => (
            <CheckRow key={v.habit.id} view={v} onOpen={() => onOpen(v.habit.id)} onLog={(value) => log.mutate({ habitId: v.habit.id, day: model.today, value })} />
          ))}
        </View>
      ) : (
        <ThemedText themeColor="textSecondary">Nothing due today.</ThemedText>
      )}
      {footer ? <Notice icon="information-circle-outline" text={footer} /> : null}
    </View>
  );
}

/* ---------- Goals ---------- */

function Goals({ model, onNew }: { model: CompassModel; onNew: () => void }) {
  if (!model.goals.length) {
    return (
      <View style={styles.gap}>
        <Empty icon="flag-outline" title="No goals this quarter" hint="A goal is something to finish by the end of the quarter, with milestones and habits behind it." />
        <Button label="Add a goal" onPress={onNew} />
      </View>
    );
  }
  return (
    <View style={styles.gap}>
      {model.goals.map((g) => (
        <GoalCard key={g.goal.id} view={g} elapsed={model.elapsed} />
      ))}
      {model.ongoing.length ? (
        <ThemedText type="caption" themeColor="textSecondary">
          {model.ongoing.length} ongoing {model.ongoing.length === 1 ? 'habit' : 'habits'} aren&apos;t tied to a goal.
        </ThemedText>
      ) : null}
      {model.goals.length < MAX_GOALS ? <Button label="New goal" kind="plain" icon="add" onPress={onNew} /> : null}
    </View>
  );
}

export function GoalCard({ view, elapsed }: { view: GoalView; elapsed: number }) {
  const color = useGoalColor(view.goal.color);
  const status =
    view.progress === null
      ? `${pct(view.consistency)} consistent`
      : `${view.onPace ? 'On track' : 'Behind'} · ${pct(view.progress)}`;
  return (
    <Card onPress={() => router.push({ pathname: '/compass/goal/[id]', params: { id: view.goal.id } })}>
      <View style={styles.between}>
        <View style={styles.titleRow}>
          <View style={[styles.swatch, { backgroundColor: color }]} />
          <ThemedText type="heading" numberOfLines={1} style={{ flexShrink: 1 }}>
            {view.goal.name}
          </ThemedText>
        </View>
        <ThemedText type="caption" style={{ color: view.onPace === false ? undefined : color }} themeColor={view.onPace === false ? 'danger' : undefined}>
          {status}
        </ThemedText>
      </View>
      {view.progress !== null ? <PaceBar progress={view.progress} elapsed={elapsed} color={color} /> : null}
      <ThemedText type="caption" themeColor="textSecondary">
        {view.next ? `Next: ${view.next.title}${view.next.dueOn ? ` · ${shortDay(view.next.dueOn)}` : ''}` : view.goal.milestones.length ? 'All milestones done' : 'No milestones'}
        {view.weekTarget ? ` · ${view.weekDone}/${view.weekTarget} habit check-ins this week` : ''}
      </ThemedText>
    </Card>
  );
}

/* ---------- Habits ---------- */

function Habits({ model, onOpen, onNew }: { model: CompassModel; onOpen: (id: string) => void; onNew: () => void }) {
  if (!model.habits.length) {
    return (
      <View style={styles.gap}>
        <Empty icon="repeat-outline" title="No habits yet" hint="Add one to check in each day." />
        <Button label="Add a habit" onPress={onNew} />
      </View>
    );
  }
  return (
    <View style={styles.gap}>
      <WeekByWeek model={model} />
      {model.habits.map((v) => (
        <HabitCard key={v.habit.id} view={v} onOpen={() => onOpen(v.habit.id)} />
      ))}
    </View>
  );
}

function WeekByWeek({ model }: { model: CompassModel }) {
  const theme = useTheme();
  const longest = longestStreak(model);
  return (
    <Card>
      <ThemedText type="smallBold">Week by week</ThemedText>
      <WeekStrip weeks={weekByWeek(model)} color={theme.text} label="Share of habit targets hit, week by week" />
      <ThemedText type="caption" themeColor="textSecondary">
        All habits combined.{longest ? ` Longest streak: ${longest.habit.name}, ${longest.streak.current} in a row.` : ''}
      </ThemedText>
    </Card>
  );
}

export function HabitCard({ view, onOpen }: { view: HabitView; onOpen: () => void }) {
  const color = useGoalColor(view.goal?.color);
  const log = useLogHabit();
  const counted = view.habit.kind === 'count';
  return (
    <Card>
      <View style={styles.between}>
        <ThemedText type="default" numberOfLines={1} style={{ flexShrink: 1 }} onPress={onOpen}>
          {view.habit.name}
          {view.paused ? '  (paused)' : ''}
        </ThemedText>
        <IconButton name="ellipsis-horizontal" label={`Open ${view.habit.name}`} onPress={onOpen} />
      </View>
      <ThemedText type="caption" themeColor="textSecondary">
        {view.goal ? `${view.goal.name} · ` : ''}
        {habitSub(view)}
      </ThemedText>
      <DayStrip
        days={view.days}
        color={color}
        onPick={(d) => (counted ? onOpen() : log.mutate({ habitId: view.habit.id, day: d.day, value: d.met ? 0 : 1 }))}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.three, gap: Spacing.three },
  gap: { gap: Spacing.three },
  retry: { margin: Spacing.three },
  actions: { flexDirection: 'row' },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.two },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, flexShrink: 1 },
  swatch: { width: 10, height: 10, borderRadius: 5 },
});
