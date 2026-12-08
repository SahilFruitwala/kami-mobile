/** Mobile-side display helpers for Compass (labels, colours, steps). Pure. */
import type { CompassHabit } from '@/lib/api/compass';
import type { GoalColor } from './colors';
import type { ScheduleRule } from './engine';

/** Index 0 = Monday, matching `weekday()` in `dates.ts`. */
export const DAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
export const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** Goal colours, from the web's `compass.css` (light, dark). */
const GOAL_HEX: Record<GoalColor | 'none', [light: string, dark: string]> = {
  persimmon: ['#c4532a', '#ff7a45'],
  indigo: ['#3b4aa0', '#8c99f0'],
  bamboo: ['#4f7d58', '#7fbf8a'],
  ochre: ['#b8802f', '#e3b066'],
  plum: ['#874166', '#d58ab2'],
  teal: ['#2f7a83', '#6cc3cc'],
  none: ['#8b8375', '#a59d8f'],
};

export const goalHex = (color: GoalColor | null | undefined, scheme: 'light' | 'dark') => GOAL_HEX[color ?? 'none'][scheme === 'dark' ? 1 : 0];

export const pct = (x: number | null | undefined) => (x == null ? '—' : `${Math.round(x * 100)}%`);

export function scheduleLabel(rule: ScheduleRule): string {
  if (rule.rule === 'daily') return 'Every day';
  if (rule.rule === 'per_week') return rule.perWeek === 1 ? 'Once a week' : `${rule.perWeek}× a week`;
  const d = rule.days;
  if (d.length === 5 && d.every((x, i) => x === i)) return 'Weekdays';
  if (d.length === 2 && d[0] === 5 && d[1] === 6) return 'Weekends';
  return d.map((x) => DAY_NAMES[x]).join(', ');
}

export const currentRule = (habit: Pick<CompassHabit, 'schedules'>) => habit.schedules[habit.schedules.length - 1]!;

/** 8000 steps → "8k"; everything else as typed. */
export function amount(value: number, unit: string | null): string {
  const n = unit?.toLowerCase() === 'steps' && value >= 1000 ? `${+(value / 1000).toFixed(1)}k` : `${+value.toFixed(1)}`;
  return unit ? `${n} ${unit}` : n;
}

/** Step size for the + button of a counted habit, scaled to its target. */
export function stepFor(habit: Pick<CompassHabit, 'target'>): number {
  const t = habit.target ?? 1;
  if (t >= 5000) return 1000;
  if (t >= 500) return 100;
  if (t >= 60) return 15;
  if (t >= 20) return 5;
  return 1;
}

/** "Mon 3 Nov" style label for a day in a habit's week strip. */
export function shortDay(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  return `${DAY_NAMES[(d.getUTCDay() + 6) % 7]} ${d.getUTCDate()}`;
}
