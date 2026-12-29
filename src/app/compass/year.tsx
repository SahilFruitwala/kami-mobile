import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { Card, useGoalColor } from '@/components/compass/parts';
import { RequireServer } from '@/components/require-server';
import { ThemedText } from '@/components/themed-text';
import { Button, Empty, IconButton } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useCompass, useYear } from '@/hooks/use-compass';
import { useTheme } from '@/hooks/use-theme';
import { describeError } from '@/lib/api/errors';
import { quarterId, quarterRange, type QuarterKey } from '@/lib/compass/dates';
import { pct } from '@/lib/compass/format';
import { monthTitle } from '@/lib/compass/calendar';
import { buildYear, type YearGoal, type YearModel } from '@/lib/compass/year';

const MONTHS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
const qlabel = (q: QuarterKey) => `Q${q.quarter}`;

export default function YearScreen() {
  return (
    <RequireServer what="The year view">
      <Year />
    </RequireServer>
  );
}

function Year() {
  const theme = useTheme();
  const compass = useCompass();
  const [picked, setPicked] = useState<number | null>(null);
  const thisYear = compass.model ? Number(compass.model.today.slice(0, 4)) : null;
  const year = picked ?? thisYear;
  const query = useYear(year);
  const { data } = query;
  const failed = year === null ? compass : query;
  const { error } = failed;
  const model = useMemo(() => (data ? buildYear(data) : null), [data]);

  return (
    <ScrollView contentContainerStyle={styles.content} style={{ backgroundColor: theme.background }}>
      <View style={styles.between}>
        <ThemedText type="title">{year ?? 'Year'}</ThemedText>
        {year !== null && thisYear !== null ? (
          <View style={styles.row}>
            <IconButton name="chevron-back" label={`${year - 1}`} onPress={() => setPicked(year - 1)} />
            {year < thisYear ? <IconButton name="chevron-forward" label={`${year + 1}`} onPress={() => setPicked(year + 1)} /> : null}
          </View>
        ) : null}
      </View>
      {!model ? <Empty icon={error ? 'alert-circle-outline' : 'hourglass-outline'} title={error ? "The year couldn't load" : 'Loading…'} hint={error ? describeError(error) : undefined} /> : null}
      {error && !model ? <Button label="Try again" onPress={() => void failed.refetch()} disabled={failed.isRefetching} /> : null}
      {model ? (
        <>
          <ThemedText type="heading">Quarters</ThemedText>
          {model.quarters.map((q) => (
            <QuarterRow key={q.quarter.quarter} q={q} />
          ))}
          <HabitMonths model={model} />
        </>
      ) : null}
    </ScrollView>
  );
}

function QuarterRow({ q }: { q: YearModel['quarters'][number] }) {
  const done = q.goals.filter((g) => g.goal.outcome === 'done').length;
  const summary =
    q.mode === 'future'
      ? 'Not planned yet'
      : !q.goals.length
        ? 'No goals'
        : q.mode === 'current'
          ? `${q.goals.length} ${q.goals.length === 1 ? 'goal' : 'goals'} in progress`
          : `${done} of ${q.goals.length} done`;
  const open = q.mode === 'current' ? () => router.push('/compass') : q.mode === 'past' && q.goals.length ? () => router.push({ pathname: '/compass/quarter/[id]', params: { id: quarterId(q.quarter) } }) : undefined;
  return (
    <Card onPress={open}>
      <View style={styles.between}>
        <ThemedText type="heading">
          {qlabel(q.quarter)}
          {q.mode === 'current' ? '  · Now' : ''}
        </ThemedText>
        <ThemedText type="caption" themeColor="textSecondary">
          {quarterRange(q.quarter)}
        </ThemedText>
      </View>
      <ThemedText type="caption" themeColor="textSecondary">
        {summary}
      </ThemedText>
      {q.goals.map((g) => (
        <GoalChip key={g.goal.id} g={g} current={q.mode === 'current'} />
      ))}
    </Card>
  );
}

function GoalChip({ g, current }: { g: YearGoal; current: boolean }) {
  const { goal } = g;
  const color = useGoalColor(goal.color);
  const mark = goal.outcome === 'done' ? '✓' : goal.outcome === 'dropped' ? '✕' : goal.outcome === 'carried' ? `→ ${g.to ? qlabel(g.to) : ''}` : current ? pct(g.progress) : '';
  return (
    <View style={styles.titleRow}>
      <View style={[styles.swatch, { backgroundColor: color }]} />
      <ThemedText style={[{ flexShrink: 1 }, goal.outcome === 'dropped' ? { opacity: 0.5 } : null]} numberOfLines={1}>
        {goal.name}
        {g.from ? `  (from ${qlabel(g.from)})` : ''}
      </ThemedText>
      {mark ? (
        <ThemedText type="caption" themeColor="textSecondary">
          {mark}
        </ThemedText>
      ) : null}
    </View>
  );
}

function MonthSquare({ color, ratio, label }: { color: YearModel['rows'][number]['color']; ratio: number | null; label: string }) {
  const theme = useTheme();
  const fill = useGoalColor(color);
  return (
    <View style={styles.cell}>
      <View
        accessible
        accessibilityLabel={`${label}: ${ratio === null ? 'no data' : `${pct(ratio)} of weekly targets`}`}
        style={[styles.square, { backgroundColor: ratio === null ? theme.backgroundSelected : fill, opacity: ratio === null ? 0.5 : 0.18 + 0.82 * Math.max(0, Math.min(1, ratio)) }]}
      />
    </View>
  );
}

function HabitMonths({ model }: { model: YearModel }) {
  const [showArchived, setShowArchived] = useState(false);
  if (!model.rows.length) return null;
  const live = model.rows.filter((r) => !r.archived);
  const archived = model.rows.filter((r) => r.archived);
  const rows = showArchived ? [...live, ...archived] : live;
  return (
    <View style={styles.gap}>
      <ThemedText type="heading">Habits by month</ThemedText>
      <Card>
        <View style={styles.monthRow}>
          <View style={styles.nameCol} />
          {MONTHS.map((m, i) => (
            <ThemedText key={i} type="caption" themeColor={i === model.currentMonth ? 'accent' : 'textSecondary'} style={styles.cell}>
              {m}
            </ThemedText>
          ))}
        </View>
        {rows.map((row) => (
          <View key={row.id} style={styles.monthRow}>
            <ThemedText type="caption" numberOfLines={1} style={[styles.nameCol, row.archived ? { opacity: 0.5 } : null]}>
              {row.name}
            </ThemedText>
            {row.months.map((r, i) => (
              <MonthSquare key={i} color={row.color} ratio={r} label={`${row.name}, ${monthTitle(`${model.year}-${String(i + 1).padStart(2, '0')}`)}`} />
            ))}
          </View>
        ))}
      </Card>
      <ThemedText type="caption" themeColor="textSecondary">
        Darker means more of the weekly target was hit that month.
      </ThemedText>
      {archived.length ? <Button kind="plain" label={showArchived ? 'Hide archived' : `Show ${archived.length} archived`} onPress={() => setShowArchived((v) => !v)} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.three, gap: Spacing.three },
  gap: { gap: Spacing.two },
  row: { flexDirection: 'row' },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.two },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  swatch: { width: 10, height: 10, borderRadius: 5 },
  monthRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 3 },
  nameCol: { width: 84, paddingRight: Spacing.one },
  cell: { flex: 1, textAlign: 'center', alignItems: 'center' },
  square: { width: 14, height: 14, borderRadius: Radius.sm ?? 3 },
});
