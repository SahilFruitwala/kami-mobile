import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { GoalForm } from '@/components/compass/forms';
import { Card, useGoalColor } from '@/components/compass/parts';
import { quarterLabel } from '@/components/compass/rhythm';
import { RequireServer } from '@/components/require-server';
import { ThemedText } from '@/components/themed-text';
import { Button, Empty } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useQuarter } from '@/hooks/use-compass';
import { useTheme } from '@/hooks/use-theme';
import type { QuarterGoal } from '@/lib/api/compass';
import { describeError, isTransient } from '@/lib/api/errors';
import { quarterRange } from '@/lib/compass/dates';

export default function QuarterScreen() {
  return (
    <RequireServer what="Quarters">
      <Quarter />
    </RequireServer>
  );
}

function Quarter() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const theme = useTheme();
  const { data, isPending, error, refetch, isRefetching } = useQuarter(id);
  const [form, setForm] = useState<{ goal: QuarterGoal | null } | null>(null);

  // The quarter you're in lives on the main tab.
  useEffect(() => {
    if (data?.mode === 'current') router.replace('/compass');
  }, [data?.mode]);

  // Only an answer from the server says the quarter is closed; anything else is worth another try.
  if (!data && error && isTransient(error)) {
    return (
      <View style={styles.failed}>
        <Empty icon="alert-circle-outline" title="Couldn't load this quarter" hint={describeError(error)} />
        <Button label="Try again" onPress={() => void refetch()} disabled={isRefetching} />
      </View>
    );
  }
  if (!data) {
    return isPending ? (
      <Empty icon="hourglass-outline" title="Loading…" />
    ) : (
      <Empty icon="calendar-outline" title="That quarter isn't open" hint="You can look back at past quarters, and plan the next one in the last two weeks of this one." />
    );
  }

  const planning = data.mode === 'planning';
  return (
    <ScrollView contentContainerStyle={styles.content} style={{ backgroundColor: theme.background }}>
      <ThemedText type="title">
        {planning ? 'Plan ' : ''}
        {quarterLabel(data.quarter)}
      </ThemedText>
      <ThemedText themeColor="textSecondary">
        {quarterRange(data.quarter)}.{' '}
        {planning ? 'Draft goals and milestones now; they go live on the first day. Habits are added once it starts.' : 'Read-only. This is how the quarter ended.'}
      </ThemedText>
      {data.goals.length ? (
        data.goals.map((g) => <GoalRow key={g.id} goal={g} planning={planning} onEdit={planning ? () => setForm({ goal: g }) : undefined} />)
      ) : (
        <Empty
          icon="flag-outline"
          title={planning ? 'No goals drafted yet' : 'No goals that quarter'}
          hint={planning ? 'One to three goals tends to work best. Add a few dated milestones to each.' : 'Nothing was planned for this quarter.'}
        />
      )}
      {planning ? <Button label="New goal" icon="add" onPress={() => setForm({ goal: null })} /> : null}
      {data.retro ? (
        <View style={styles.gap}>
          <ThemedText type="heading">What it taught you</ThemedText>
          <Card>
            <ThemedText>{data.retro}</ThemedText>
          </Card>
        </View>
      ) : null}
      <GoalForm visible={form != null} editing={form?.goal ?? null} next onClose={() => setForm(null)} />
    </ScrollView>
  );
}

const OUTCOME = { done: '✓ Done', carried: '→ Carried over', dropped: '✕ Dropped' } as const;

function GoalRow({ goal, planning, onEdit }: { goal: QuarterGoal; planning: boolean; onEdit?: () => void }) {
  const color = useGoalColor(goal.color);
  const done = goal.milestones.filter((m) => m.done).length;
  return (
    <Card onPress={onEdit}>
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
      <ThemedText type="caption" themeColor="textSecondary">
        {!goal.milestones.length ? 'No milestones' : planning ? `${goal.milestones.length} ${goal.milestones.length === 1 ? 'milestone' : 'milestones'}` : `${done} of ${goal.milestones.length} milestones done`}
        {goal.outcome ? ` · ${OUTCOME[goal.outcome]}` : planning ? '' : ' · Not sorted yet'}
        {goal.carriedFromGoalId ? ' · Carried over from last quarter' : ''}
      </ThemedText>
    </Card>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.three, gap: Spacing.three },
  gap: { gap: Spacing.two },
  failed: { flex: 1, padding: Spacing.three },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  swatch: { width: 10, height: 10, borderRadius: 5 },
});
