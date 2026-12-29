/** Small readings of the Compass model, shared by the Compass tab and the Library's strip. Pure. */
import { currentRule } from './format';
import type { CompassModel, HabitView } from './model';

/** Today's habits for the Library: null (show nothing) until there is at least one habit. */
export function todayStrip(model: CompassModel | null) {
  if (!model?.habits.length) return null;
  const items = model.todayList;
  return { items, done: items.filter((h) => h.metToday).length };
}

/** What one tap on a habit logs for today: its full target, or nothing when it is already done. */
export const tapValue = (v: HabitView) => (v.metToday ? 0 : v.habit.kind === 'count' ? (v.habit.target ?? 1) : 1);

/** Progress this week for a times-a-week habit, else its goal. */
export function todaySub(v: HabitView): string {
  if (currentRule(v.habit).rule === 'per_week') return `${v.thisWeek.done} of ${v.thisWeek.target} this week`;
  return v.goal?.name ?? 'Ongoing';
}

/** Share of all habits' targets hit, one ratio per week of the quarter. */
export function weekByWeek(model: CompassModel): (number | null)[] {
  return model.weeks.map((_, i) => {
    const xs = model.habits.map((h) => h.weeks[i]).filter((x): x is number => x != null);
    return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
  });
}

/** The habit with the longest current streak, if any is longer than one. */
export const longestStreak = (model: CompassModel) =>
  model.habits.reduce<HabitView | null>((best, h) => (h.streak.current > (best?.streak.current ?? 1) ? h : best), null);
