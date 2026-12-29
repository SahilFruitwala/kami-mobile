import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Card, useGoalColor } from '@/components/compass/parts';
import { ReviewSuggestions } from '@/components/compass/review-suggestions';
import { ThemedText } from '@/components/themed-text';
import { Button, Field, Sheet } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useCloseQuarter, useSaveReview } from '@/hooks/use-compass';
import type { CompassGoal, CompassRhythm, GoalOutcome, ReviewAnswers } from '@/lib/api/compass';
import { quarterId, type QuarterKey } from '@/lib/compass/dates';
import { goalProgress } from '@/lib/compass/engine';
import { pct, shortDay } from '@/lib/compass/format';
import type { CompassModel } from '@/lib/compass/model';

export const quarterLabel = (q: QuarterKey) => `Q${q.quarter} ${q.year}`;

const OUTCOME_LABEL: Record<GoalOutcome, string> = { done: '✓ Done', carried: '→ Carried over', dropped: '✕ Dropped' };

/** Close-the-quarter and plan-the-next prompts, shown only while they apply. */
export function RhythmBanners({ rhythm, onRetro }: { rhythm: CompassRhythm; onRetro: () => void }) {
  const { retro, planningOpen, next } = rhythm;
  if (!retro && !planningOpen) return null;
  return (
    <View style={styles.gap}>
      {retro ? (
        <Card onPress={onRetro}>
          <ThemedText type="heading">Close {quarterLabel(retro.quarter)}</ThemedText>
          <ThemedText type="caption" themeColor="textSecondary">
            {retro.goals.length} {retro.goals.length === 1 ? 'goal needs' : 'goals need'} a decision. Unsorted goals are dropped after {shortDay(retro.deadline)}.
          </ThemedText>
          <ThemedText type="smallBold" themeColor="accent">
            Start retro
          </ThemedText>
        </Card>
      ) : null}
      {planningOpen ? (
        <Card onPress={() => router.push({ pathname: '/compass/quarter/[id]', params: { id: quarterId(next.quarter) } })}>
          <ThemedText type="heading">Plan {quarterLabel(next.quarter)}</ThemedText>
          <ThemedText type="caption" themeColor="textSecondary">
            {next.goalCount
              ? `${next.goalCount} ${next.goalCount === 1 ? 'goal' : 'goals'} drafted. They start on day one of the quarter.`
              : 'Planning is open. Draft the goals for next quarter.'}
          </ThemedText>
        </Card>
      ) : null}
    </View>
  );
}

const QUESTIONS: [keyof ReviewAnswers, string, string][] = [
  ['moved', 'What moved a goal forward?', 'Finished the VPC lab, ran twice'],
  ['blocked', 'What got in the way?', 'Late meetings ate study time'],
  ['change', 'One change for next week', 'Study before work, not after'],
];

/** Open Friday → Tuesday. Saves a moment after you stop typing, and on leaving a field. */
export function ReviewCard({ rhythm, model, onOpenHabit }: { rhythm: CompassRhythm; model: CompassModel; onOpenHabit: (id: string) => void }) {
  const week = rhythm.reviewWeek;
  const { mutate, isPending } = useSaveReview();
  const [answers, setAnswers] = useState<ReviewAnswers>(rhythm.review ?? { moved: '', blocked: '', change: '' });
  const [saved, setSaved] = useState(!!rhythm.review);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  if (!week) return null;

  const save = (next: ReviewAnswers) => {
    clearTimeout(timer.current);
    mutate({ weekStart: week, answers: next }, { onSuccess: () => setSaved(true) });
  };

  const change = (key: keyof ReviewAnswers, text: string) => {
    const next = { ...answers, [key]: text };
    setAnswers(next);
    setSaved(false);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => save(next), 900);
  };

  return (
    <View style={styles.gap}>
      <View style={styles.between}>
        <ThemedText type="heading">Weekly review</ThemedText>
        <ThemedText type="caption" themeColor="textSecondary">
          Week of {shortDay(week)} · {isPending ? 'Saving…' : saved ? 'Saved' : 'Not saved yet'}
        </ThemedText>
      </View>
      <Card>
        {QUESTIONS.map(([key, q, hint]) => (
          <View key={key} style={styles.field}>
            <ThemedText type="smallBold">{q}</ThemedText>
            <Field
              autoCapitalize="sentences"
              multiline
              maxLength={1000}
              placeholder={hint}
              value={answers[key]}
              onChangeText={(t) => change(key, t)}
              onBlur={() => !saved && save(answers)}
            />
          </View>
        ))}
        <ReviewSuggestions model={model} onOpenHabit={onOpenHabit} />
      </Card>
    </View>
  );
}

/** One goal at a time: Done, Carry over or Drop; then what the quarter taught you. */
export function RetroSheet({ rhythm, visible, onClose }: { rhythm: CompassRhythm; visible: boolean; onClose: () => void }) {
  const retro = rhythm.retro;
  return (
    <Sheet visible={visible && !!retro} onClose={onClose} title={retro ? `Close ${quarterLabel(retro.quarter)}` : 'Retro'}>
      {retro && visible ? <RetroSteps key={quarterId(retro.quarter)} quarter={retro.quarter} goals={retro.goals} onDone={onClose} /> : null}
    </Sheet>
  );
}

function RetroSteps({ quarter, goals, onDone }: { quarter: QuarterKey; goals: CompassGoal[]; onDone: () => void }) {
  const close = useCloseQuarter();
  const [index, setIndex] = useState(0);
  const [decisions, setDecisions] = useState<{ goalId: string; outcome: GoalOutcome }[]>([]);
  const [note, setNote] = useState('');
  const goal = goals[index];
  const color = useGoalColor(goal?.color);

  const choose = (outcome: GoalOutcome) => {
    if (!goal) return;
    setDecisions((d) => [...d, { goalId: goal.id, outcome }]);
    setIndex((i) => i + 1);
  };

  if (goal) {
    const progress = goalProgress(goal.milestones.map((m) => ({ weight: m.weight, done: m.done })));
    const done = goal.milestones.filter((m) => m.done).length;
    return (
      <View style={styles.gap}>
        <ThemedText type="caption" themeColor="textSecondary">
          Goal {index + 1} of {goals.length}
        </ThemedText>
        <Card>
          <View style={styles.titleRow}>
            <View style={[styles.swatch, { backgroundColor: color }]} />
            <ThemedText type="heading" style={{ flexShrink: 1 }}>
              {goal.name}
            </ThemedText>
          </View>
          {goal.why ? (
            <ThemedText type="caption" themeColor="textSecondary">
              {goal.why}
            </ThemedText>
          ) : null}
          <ThemedText>{goal.milestones.length ? `${done} of ${goal.milestones.length} milestones done · ${pct(progress)}` : 'No milestones'}</ThemedText>
          {goal.milestones.map((m) => (
            <ThemedText key={m.id} type="caption" themeColor={m.done ? 'success' : 'textSecondary'}>
              {m.done ? '✓ ' : '○ '}
              {m.title}
            </ThemedText>
          ))}
        </Card>
        <Button label="✓ Done" onPress={() => choose('done')} />
        <Button label="→ Carry over" kind="plain" onPress={() => choose('carried')} />
        <Button label="✕ Drop" kind="danger" onPress={() => choose('dropped')} />
        <ThemedText type="caption" themeColor="textSecondary">
          Carry over moves the goal, its unfinished milestones and its habits into this quarter. Done keeps its habits as ongoing. Drop archives its habits.
        </ThemedText>
      </View>
    );
  }

  return (
    <View style={styles.gap}>
      {decisions.map((d) => (
        <View key={d.goalId} style={styles.between}>
          <ThemedText style={{ flexShrink: 1 }}>{goals.find((g) => g.id === d.goalId)?.name}</ThemedText>
          <ThemedText type="caption" themeColor="textSecondary">
            {OUTCOME_LABEL[d.outcome]}
          </ThemedText>
        </View>
      ))}
      <ThemedText type="smallBold">What did this quarter teach you?</ThemedText>
      <Field autoCapitalize="sentences" multiline maxLength={2000} placeholder="Fewer goals went further. Mornings work, evenings don't." value={note} onChangeText={setNote} />
      <Button
        label={`Close ${quarterLabel(quarter)}`}
        disabled={close.isPending}
        onPress={() => close.mutate({ quarter: quarterId(quarter), decisions, note: note.trim() || null }, { onSuccess: onDone })}
      />
      <Button
        label="Start over"
        kind="plain"
        onPress={() => {
          setIndex(0);
          setDecisions([]);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  gap: { gap: Spacing.three },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.two },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  swatch: { width: 10, height: 10, borderRadius: 5 },
  field: { gap: Spacing.one },
});
