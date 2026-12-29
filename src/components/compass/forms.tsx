import { useState } from 'react';
import { Alert, Pressable, StyleSheet, View, useColorScheme } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Chip, ChipRow, Field, IconButton, Sheet } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { DayButton, DayGrid } from '@/components/compass/day-field';
import { HabitReadingLinks } from '@/components/compass/habit-reading-links';
import { useCompass, useCompassActions } from '@/hooks/use-compass';
import type { CompassGoal, CompassHabit } from '@/lib/api/compass';
import { GOAL_COLORS, type GoalColor } from '@/lib/compass/colors';
import { shortDay, type IsoDay } from '@/lib/compass/dates';
import { canSetStart, dueBounds, goalBody, habitPatchBody, newHabitBody, startBounds, startMovesLater, type HabitDraft, type MilestoneDraft } from '@/lib/compass/drafts';
import type { ScheduleRule } from '@/lib/compass/engine';
import { DAY_NAMES, currentRule, goalHex } from '@/lib/compass/format';
import type { HabitView } from '@/lib/compass/model';

/* ---------- habit ---------- */

type HabitFormProps = { visible: boolean; goals: CompassGoal[]; editing: HabitView | null; defaultGoalId?: string | null; onClose: () => void };

export function HabitForm(props: HabitFormProps) {
  return (
    <Sheet visible={props.visible} onClose={props.onClose} title={props.editing ? 'Edit habit' : 'New habit'}>
      {/* Mounted per opening so the draft starts from the habit each time. */}
      {props.visible ? <HabitFields {...props} /> : null}
    </Sheet>
  );
}

type ScheduleKind = ScheduleRule['rule'];

function HabitFields({ goals, editing, defaultGoalId, onClose }: HabitFormProps) {
  const { createHabit, updateHabit } = useCompassActions();
  const { data } = useCompass();
  const h: CompassHabit | undefined = editing?.habit;
  const rule = h ? currentRule(h) : null;

  const [name, setName] = useState(h?.name ?? '');
  const [goalId, setGoalId] = useState<string | null>(h ? h.goalId : (defaultGoalId ?? null));
  const [kind, setKind] = useState<'check' | 'count'>(h?.kind ?? 'check');
  const [target, setTarget] = useState(h?.target != null ? String(h.target) : '');
  const [unit, setUnit] = useState(h?.unit ?? '');
  const [sched, setSched] = useState<ScheduleKind>(rule?.rule ?? 'daily');
  const [days, setDays] = useState<number[]>(rule?.rule === 'days' ? rule.days : [0, 1, 2, 3, 4]);
  const [perWeek, setPerWeek] = useState(rule?.rule === 'per_week' ? rule.perWeek : 3);

  const [startedOn, setStartedOn] = useState<IsoDay | null>(null);
  const [pickingStart, setPickingStart] = useState(false);

  const schedule: ScheduleRule = sched === 'daily' ? { rule: 'daily' } : sched === 'days' ? { rule: 'days', days: [...days].sort() } : { rule: 'per_week', perWeek };
  const num = Number(target.replace(',', '.'));
  const valid = name.trim().length > 0 && (kind === 'check' || num > 0) && (sched !== 'days' || days.length > 0);

  const start = startedOn ?? h?.createdOn ?? data?.today ?? '';

  const submit = () => {
    if (!data) return;
    const draft: HabitDraft = { name, goalId, kind, target: num, unit, schedule, startedOn };
    if (!h) return createHabit.mutate(newHabitBody(draft, data.today), { onSuccess: onClose });
    const save = () => updateHabit.mutate({ id: h.id, patch: habitPatchBody(draft, h) }, { onSuccess: onClose });
    if (!startMovesLater(draft, h)) return save();
    Alert.alert('Move the start later?', 'Check-ins before the new start date will be removed.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Move start', style: 'destructive', onPress: save },
    ]);
  };

  return (
    <View style={styles.stack}>
      <Field autoCapitalize="sentences" placeholder="Habit (e.g. Read 20 pages)" value={name} onChangeText={setName} maxLength={120} />
      <ThemedText type="smallBold">Goal</ThemedText>
      <ChipRow flush>
        <Chip label="Ongoing" selected={goalId === null} onPress={() => setGoalId(null)} />
        {goals.map((g) => (
          <Chip key={g.id} label={g.name} selected={goalId === g.id} onPress={() => setGoalId(g.id)} />
        ))}
      </ChipRow>
      <ThemedText type="smallBold">Tracked as</ThemedText>
      <ChipRow flush>
        <Chip label="Done / not done" selected={kind === 'check'} onPress={() => setKind('check')} />
        <Chip label="An amount" selected={kind === 'count'} onPress={() => setKind('count')} />
      </ChipRow>
      {kind === 'count' ? (
        <View style={styles.row}>
          <View style={{ flex: 1 }}>
            <Field keyboardType="decimal-pad" placeholder="Daily target" value={target} onChangeText={setTarget} />
          </View>
          <View style={{ flex: 1 }}>
            <Field placeholder="Unit (pages…)" value={unit} onChangeText={setUnit} maxLength={24} />
          </View>
        </View>
      ) : null}
      <ThemedText type="smallBold">How often</ThemedText>
      <ChipRow flush>
        <Chip label="Every day" selected={sched === 'daily'} onPress={() => setSched('daily')} />
        <Chip label="Certain days" selected={sched === 'days'} onPress={() => setSched('days')} />
        <Chip label="Times a week" selected={sched === 'per_week'} onPress={() => setSched('per_week')} />
      </ChipRow>
      {sched === 'days' ? (
        <ChipRow flush>
          {DAY_NAMES.map((d, i) => (
            <Chip key={d} label={d} selected={days.includes(i)} onPress={() => setDays((cur) => (cur.includes(i) ? cur.filter((x) => x !== i) : [...cur, i]))} />
          ))}
        </ChipRow>
      ) : null}
      {sched === 'per_week' ? (
        <ChipRow flush>
          {[1, 2, 3, 4, 5, 6, 7].map((n) => (
            <Chip key={n} label={`${n}×`} selected={perWeek === n} onPress={() => setPerWeek(n)} />
          ))}
        </ChipRow>
      ) : null}
      {h ? (
        <ThemedText type="caption" themeColor="textSecondary">
          Schedule changes apply from this week. Earlier weeks keep their old target.
        </ThemedText>
      ) : null}
      {data && canSetStart(h ?? null, data.today) ? (
        <>
          <ThemedText type="smallBold">Started on</ThemedText>
          <DayButton label="Started on" text={start === data.today ? 'Today' : shortDay(start)} open={pickingStart} onPress={() => setPickingStart((v) => !v)} />
          {pickingStart ? (
            <DayGrid
              value={start}
              today={data.today}
              weekStart={data.weekStart}
              bounds={startBounds(data.today)}
              onPick={(day) => {
                setStartedOn(day);
                setPickingStart(false);
              }}
            />
          ) : null}
          <ThemedText type="caption" themeColor="textSecondary">
            Already doing it? Pick when you began, then open the habit to tick off those days.
            {h ? " You can change this during the habit's first week." : ''}
          </ThemedText>
        </>
      ) : null}
      {h && h.kind === 'check' ? <HabitReadingLinks habitId={h.id} /> : null}
      <Button label={h ? 'Save' : 'Add habit'} onPress={submit} disabled={!data || !valid || createHabit.isPending || updateHabit.isPending} />
    </View>
  );
}

/* ---------- goal ---------- */

const BLANK: MilestoneDraft = { title: '', weight: 'M', dueOn: null };
type GoalFormProps = { visible: boolean; editing: CompassGoal | null; /** Draft for the next quarter while planning is open. */ next?: boolean; onClose: () => void; onCreated?: (id: string) => void };

export function GoalForm(props: GoalFormProps) {
  return (
    <Sheet visible={props.visible} onClose={props.onClose} title={props.editing ? 'Edit goal' : 'New goal'}>
      {props.visible ? <GoalFields {...props} /> : null}
    </Sheet>
  );
}

function GoalFields({ editing, next, onClose, onCreated }: GoalFormProps) {
  const { createGoal, updateGoal } = useCompassActions();
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const [name, setName] = useState(editing?.name ?? '');
  const [why, setWhy] = useState(editing?.why ?? '');
  const [color, setColor] = useState<GoalColor>(editing?.color ?? 'persimmon');
  const [ms, setMs] = useState<MilestoneDraft[]>(editing?.milestones.map((m) => ({ id: m.id, title: m.title, weight: m.weight, dueOn: m.dueOn })) ?? [BLANK]);
  /** The milestone whose date is being picked. */
  const [picking, setPicking] = useState<number | null>(null);
  const { data } = useCompass();

  const edit = (i: number, patch: Partial<MilestoneDraft>) => setMs((cur) => cur.map((m, j) => (j === i ? { ...m, ...patch } : m)));

  const submit = () => {
    const input = goalBody({ name, why, color, milestones: ms });
    if (editing) return updateGoal.mutate({ id: editing.id, input }, { onSuccess: onClose });
    createGoal.mutate(next ? { ...input, quarter: 'next' } : input, {
      onSuccess: ({ id }) => {
        onClose();
        onCreated?.(id);
      },
    });
  };

  return (
    <View style={styles.stack}>
      <Field autoCapitalize="sentences" placeholder={next ? 'Goal for next quarter' : 'Goal for this quarter'} value={name} onChangeText={setName} maxLength={120} />
      <Field autoCapitalize="sentences" placeholder="Why it matters (optional)" value={why} onChangeText={setWhy} multiline maxLength={400} />
      <View style={styles.swatches}>
        {GOAL_COLORS.map((c) => (
          <Pressable
            key={c}
            accessibilityRole="button"
            accessibilityLabel={c}
            accessibilityState={{ selected: color === c }}
            onPress={() => setColor(c)}
            style={[styles.swatch, { backgroundColor: goalHex(c, scheme), borderWidth: color === c ? 3 : 0 }]}
          />
        ))}
      </View>
      <ThemedText type="smallBold">Milestones</ThemedText>
      <ThemedText type="caption" themeColor="textSecondary">
        Dated results that show you got there. L counts three times as much as S.
      </ThemedText>
      {ms.map((m, i) => (
        <View key={m.id ?? `new-${i}`} style={styles.milestone}>
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Field
                autoCapitalize="sentences"
                accessibilityLabel={`Milestone ${i + 1}`}
                placeholder="Practice exam ≥ 72%"
                value={m.title}
                onChangeText={(t) => edit(i, { title: t })}
                maxLength={160}
              />
            </View>
            <IconButton
              name="close"
              label={`Remove milestone ${i + 1}`}
              onPress={() => {
                setPicking(null);
                setMs((cur) => cur.filter((_, j) => j !== i));
              }}
            />
          </View>
          <View style={styles.wrap}>
            <Chip label={`Size ${m.weight}`} selected onPress={() => edit(i, { weight: m.weight === 'S' ? 'M' : m.weight === 'M' ? 'L' : 'S' })} />
            <DayButton
              label={`Milestone ${i + 1} due date`}
              text={m.dueOn ? `Due ${shortDay(m.dueOn)}` : 'No date'}
              open={picking === i}
              disabled={!data}
              onPress={() => setPicking(picking === i ? null : i)}
            />
            {m.dueOn ? (
              <IconButton
                name="close-circle-outline"
                label={`Clear milestone ${i + 1} due date`}
                onPress={() => {
                  setPicking(null);
                  edit(i, { dueOn: null });
                }}
              />
            ) : null}
          </View>
          {picking === i && data ? (
            <DayGrid
              value={m.dueOn}
              today={data.today}
              weekStart={data.weekStart}
              bounds={dueBounds(data, !!next)}
              onPick={(day) => {
                edit(i, { dueOn: day });
                setPicking(null);
              }}
            />
          ) : null}
        </View>
      ))}
      {ms.length < 12 ? <Button label="Add milestone" kind="plain" icon="add" onPress={() => setMs((cur) => [...cur, BLANK])} /> : null}
      {!editing ? (
        <ThemedText type="caption" themeColor="textSecondary">
          {next ? 'Habits are added once the quarter starts.' : "You'll add habits on the goal's page after creating it."}
        </ThemedText>
      ) : null}
      <Button label={editing ? 'Save' : 'Add goal'} onPress={submit} disabled={!name.trim() || createGoal.isPending || updateGoal.isPending} />
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: Spacing.two },
  row: { flexDirection: 'row', gap: Spacing.two, alignItems: 'center' },
  milestone: { gap: Spacing.two },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, alignItems: 'center' },
  swatches: { flexDirection: 'row', gap: Spacing.three, paddingVertical: Spacing.one },
  swatch: { width: 32, height: 32, borderRadius: Radius.pill, borderColor: '#888' },
});
