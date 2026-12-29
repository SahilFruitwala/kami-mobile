/**
 * What the goal and habit forms may pick, and what they send. Pure. The rules are the web's
 * (`compass-sheets.tsx`); the server checks the habit ones again.
 */
import type { CompassHabit, CompassSnapshot, GoalInput, HabitInput, HabitPatch } from '@/lib/api/compass';
import type { DayBounds } from './calendar';
import type { GoalColor } from './colors';
import { addDays, daysBetween, type IsoDay } from './dates';
import { BACKDATE_MAX_DAYS, EDIT_WINDOW_DAYS, type ScheduleRule, type Weight } from './engine';
import { currentRule } from './format';
import { firstDay, lastDay } from './rhythm';

/* ---------- goal ---------- */

export type MilestoneDraft = { id?: string; title: string; weight: Weight; dueOn: IsoDay | null };
export type GoalDraft = { name: string; why: string; color: GoalColor; milestones: MilestoneDraft[] };

/** A milestone is due within its goal's quarter: this one, or the next while planning it. */
export function dueBounds(snap: Pick<CompassSnapshot, 'quarter' | 'weekStart' | 'rhythm'>, next: boolean): DayBounds {
  const q = next ? snap.rhythm.next.quarter : snap.quarter;
  return { min: firstDay(q, snap.weekStart), max: lastDay(q, snap.weekStart) };
}

/** Every milestone is sent with its date: the server reads a missing one as "no date". */
export function goalBody(d: GoalDraft): GoalInput {
  return {
    name: d.name.trim(),
    why: d.why.trim() || null,
    color: d.color,
    milestones: d.milestones
      .filter((m) => m.title.trim())
      .map((m) => ({ ...(m.id ? { id: m.id } : {}), title: m.title.trim(), weight: m.weight, dueOn: m.dueOn })),
  };
}

/* ---------- habit ---------- */

export type HabitDraft = {
  name: string;
  goalId: string | null;
  kind: 'check' | 'count';
  target: number;
  unit: string;
  schedule: ScheduleRule;
  /** Null until a start is picked. */
  startedOn: IsoDay | null;
};

/** The start is set when adding a habit, and can be moved during its first week. */
export const canSetStart = (habit: Pick<CompassHabit, 'addedOn'> | null, today: IsoDay) => !habit || daysBetween(habit.addedOn, today) < EDIT_WINDOW_DAYS;

export const startBounds = (today: IsoDay): DayBounds => ({ min: addDays(today, -BACKDATE_MAX_DAYS), max: today });

/** Moving the start later removes the check-ins before it. */
export const startMovesLater = (d: Pick<HabitDraft, 'startedOn'>, habit: Pick<CompassHabit, 'createdOn'>) => !!d.startedOn && d.startedOn > habit.createdOn;

const fields = (d: HabitDraft): HabitInput => ({
  name: d.name.trim(),
  goalId: d.goalId,
  kind: d.kind,
  target: d.kind === 'count' ? d.target : null,
  unit: d.kind === 'count' ? d.unit.trim() || null : null,
  schedule: d.schedule,
});

export const newHabitBody = (d: HabitDraft, today: IsoDay): HabitInput => ({
  ...fields(d),
  ...(d.startedOn && d.startedOn !== today ? { startedOn: d.startedOn } : {}),
});

const ruleKey = (r: ScheduleRule) => (r.rule === 'days' ? `days:${r.days.join()}` : r.rule === 'per_week' ? `per_week:${r.perWeek}` : r.rule);

/** An unchanged schedule or start is left out, so neither is written again. */
export function habitPatchBody(d: HabitDraft, habit: CompassHabit): HabitPatch {
  const { schedule, ...rest } = fields(d);
  return {
    ...rest,
    ...(ruleKey(d.schedule) !== ruleKey(currentRule(habit)) ? { schedule } : {}),
    ...(d.startedOn && d.startedOn !== habit.createdOn ? { startedOn: d.startedOn } : {}),
  };
}
