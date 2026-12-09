import { useState } from 'react';
import { Pressable, StyleSheet, View, useColorScheme } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Chip, ChipRow, Field, Sheet } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { HabitReadingLinks } from '@/components/compass/habit-reading-links';
import { useCompassActions } from '@/hooks/use-compass';
import type { CompassGoal, CompassHabit, GoalInput, HabitInput } from '@/lib/api/compass';
import { GOAL_COLORS, type GoalColor } from '@/lib/compass/colors';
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

  const schedule: ScheduleRule = sched === 'daily' ? { rule: 'daily' } : sched === 'days' ? { rule: 'days', days: [...days].sort() } : { rule: 'per_week', perWeek };
  const num = Number(target.replace(',', '.'));
  const valid = name.trim().length > 0 && (kind === 'check' || num > 0) && (sched !== 'days' || days.length > 0);

  const submit = () => {
    const input: HabitInput = {
      name: name.trim(),
      goalId,
      kind,
      target: kind === 'count' ? num : null,
      unit: kind === 'count' ? unit.trim() || null : null,
      schedule,
    };
    if (h) updateHabit.mutate({ id: h.id, patch: input }, { onSuccess: onClose });
    else createHabit.mutate(input, { onSuccess: onClose });
  };

  return (
    <View style={styles.stack}>
      <Field autoCapitalize="sentences" placeholder="Habit (e.g. Read 20 pages)" value={name} onChangeText={setName} maxLength={120} />
      <ThemedText type="smallBold">Goal</ThemedText>
      <ChipRow>
        <Chip label="Ongoing" selected={goalId === null} onPress={() => setGoalId(null)} />
        {goals.map((g) => (
          <Chip key={g.id} label={g.name} selected={goalId === g.id} onPress={() => setGoalId(g.id)} />
        ))}
      </ChipRow>
      <ThemedText type="smallBold">Tracked as</ThemedText>
      <ChipRow>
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
      <ChipRow>
        <Chip label="Every day" selected={sched === 'daily'} onPress={() => setSched('daily')} />
        <Chip label="Certain days" selected={sched === 'days'} onPress={() => setSched('days')} />
        <Chip label="Times a week" selected={sched === 'per_week'} onPress={() => setSched('per_week')} />
      </ChipRow>
      {sched === 'days' ? (
        <ChipRow>
          {DAY_NAMES.map((d, i) => (
            <Chip key={d} label={d} selected={days.includes(i)} onPress={() => setDays((cur) => (cur.includes(i) ? cur.filter((x) => x !== i) : [...cur, i]))} />
          ))}
        </ChipRow>
      ) : null}
      {sched === 'per_week' ? (
        <ChipRow>
          {[1, 2, 3, 4, 5, 6, 7].map((n) => (
            <Chip key={n} label={`${n}×`} selected={perWeek === n} onPress={() => setPerWeek(n)} />
          ))}
        </ChipRow>
      ) : null}
      {h && h.kind === 'check' ? <HabitReadingLinks habitId={h.id} /> : null}
      <Button label={h ? 'Save' : 'Add habit'} onPress={submit} disabled={!valid || createHabit.isPending || updateHabit.isPending} />
    </View>
  );
}

/* ---------- goal ---------- */

type Draft = { id?: string; title: string; weight: 'S' | 'M' | 'L'; dueOn: string | null };
type GoalFormProps = { visible: boolean; editing: CompassGoal | null; /** Draft for the next quarter while planning is open. */ next?: boolean; onClose: () => void; onSaved?: () => void };

export function GoalForm(props: GoalFormProps) {
  return (
    <Sheet visible={props.visible} onClose={props.onClose} title={props.editing ? 'Edit goal' : 'New goal'}>
      {props.visible ? <GoalFields {...props} /> : null}
    </Sheet>
  );
}

function GoalFields({ editing, next, onClose, onSaved }: GoalFormProps) {
  const { createGoal, updateGoal } = useCompassActions();
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const [name, setName] = useState(editing?.name ?? '');
  const [why, setWhy] = useState(editing?.why ?? '');
  const [color, setColor] = useState<GoalColor>(editing?.color ?? 'persimmon');
  const [ms, setMs] = useState<Draft[]>(editing?.milestones.map((m) => ({ id: m.id, title: m.title, weight: m.weight, dueOn: m.dueOn })) ?? []);

  const edit = (i: number, patch: Partial<Draft>) => setMs((cur) => cur.map((m, j) => (j === i ? { ...m, ...patch } : m)));
  const clean = ms.filter((m) => m.title.trim());

  const submit = () => {
    const input: GoalInput = {
      name: name.trim(),
      why: why.trim() || null,
      color,
      ...(next && !editing ? { quarter: 'next' as const } : {}),
      milestones: clean.map((m) => ({ ...(m.id ? { id: m.id } : {}), title: m.title.trim(), weight: m.weight, dueOn: m.dueOn })),
    };
    const done = () => {
      onSaved?.();
      onClose();
    };
    if (editing) updateGoal.mutate({ id: editing.id, input }, { onSuccess: done });
    else createGoal.mutate(input, { onSuccess: done });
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
      {ms.map((m, i) => (
        <View key={m.id ?? i} style={styles.row}>
          <View style={{ flex: 1 }}>
            <Field autoCapitalize="sentences" placeholder="Milestone" value={m.title} onChangeText={(t) => edit(i, { title: t })} maxLength={160} />
          </View>
          <Chip label={`Size ${m.weight}`} selected onPress={() => edit(i, { weight: m.weight === 'S' ? 'M' : m.weight === 'M' ? 'L' : 'S' })} />
          <Chip label="✕" onPress={() => setMs((cur) => cur.filter((_, j) => j !== i))} />
        </View>
      ))}
      {ms.length < 12 ? <Button label="Add milestone" kind="plain" icon="add" onPress={() => setMs((cur) => [...cur, { title: '', weight: 'M', dueOn: null }])} /> : null}
      <Button label={editing ? 'Save' : 'Add goal'} onPress={submit} disabled={!name.trim() || createGoal.isPending || updateGoal.isPending} />
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: Spacing.two },
  row: { flexDirection: 'row', gap: Spacing.two, alignItems: 'center' },
  swatches: { flexDirection: 'row', gap: Spacing.three, paddingVertical: Spacing.one },
  swatch: { width: 32, height: 32, borderRadius: Radius.pill, borderColor: '#888' },
});
