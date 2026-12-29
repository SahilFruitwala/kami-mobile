import type { CompassHabit, CompassSnapshot } from '@/lib/api/compass';
import type { ScheduleRule } from '@/lib/compass/engine';
import { buildModel, withLog } from '@/lib/compass/model';
import { longestStreak, tapValue, todayStrip, todaySub, weekByWeek } from '@/lib/compass/summary';

// A Wednesday.
const TODAY = '2026-11-18';
const habit = (id: string, rule: ScheduleRule, extra: Partial<CompassHabit> = {}): CompassHabit => ({
  id,
  goalId: null,
  name: id,
  kind: 'check',
  target: null,
  unit: null,
  createdOn: '2026-10-05',
  addedOn: '2026-10-05',
  pausedOn: null,
  pauses: [],
  schedules: [{ ...rule, startsOn: '2026-10-05' }],
  ...extra,
});
const snapshot = (habits: CompassHabit[], logs: [string, string, number][] = []): CompassSnapshot => ({
  today: TODAY,
  timezone: 'UTC',
  weekStart: 1,
  quarter: { year: 2026, quarter: 4 },
  goals: [{ id: 'g', name: 'Fitness', why: null, color: 'teal', milestones: [] }],
  habits,
  logs: logs.map(([habitId, day, value]) => ({ habitId, day, value })),
  contributions: [],
  rhythm: { reviewWeek: null, review: null, planningOpen: false, next: { quarter: { year: 2027, quarter: 1 }, goalCount: 0 }, retro: null },
});
const shown = (s: CompassSnapshot) => {
  const strip = todayStrip(buildModel(s));
  return strip && { ids: strip.items.map((v) => v.habit.id), done: strip.done };
};

describe('today strip', () => {
  it('is nothing without a snapshot or a habit', () => {
    expect(todayStrip(null)).toBeNull();
    expect(shown(snapshot([]))).toBeNull();
  });

  it('shows what is due today, and says so when nothing is', () => {
    const wed = habit('wed', { rule: 'days', days: [2] });
    const thu = habit('thu', { rule: 'days', days: [3] });
    const paused = habit('paused', { rule: 'daily' }, { pausedOn: '2026-11-10' });
    expect(shown(snapshot([habit('daily', { rule: 'daily' }), wed, thu, paused]))).toEqual({ ids: ['daily', 'wed'], done: 0 });
    expect(shown(snapshot([thu, paused]))).toEqual({ ids: [], done: 0 });
  });

  it('drops a times-a-week habit once its week is done, but keeps one done today', () => {
    const twice = habit('twice', { rule: 'per_week', perWeek: 2 });
    const monTue: [string, string, number][] = [['twice', '2026-11-16', 1], ['twice', '2026-11-17', 1]];
    expect(shown(snapshot([twice], monTue))).toEqual({ ids: [], done: 0 });
    expect(shown(snapshot([twice], [monTue[0], ['twice', TODAY, 1]]))).toEqual({ ids: ['twice'], done: 1 });
  });

  it('ticks and unticks in one tap, an amount to its full target', () => {
    let snap = snapshot([habit('read', { rule: 'daily' }, { kind: 'count', target: 30, unit: 'pages' }), habit('floss', { rule: 'daily' })], [['read', TODAY, 10]]);
    const tap = (i: number) => {
      const v = buildModel(snap).todayList[i];
      snap = withLog(snap, v.habit.id, TODAY, tapValue(v));
      return snap.logs.find((l) => l.habitId === v.habit.id)?.value ?? 0;
    };
    expect([tap(0), tap(1)]).toEqual([30, 1]);
    expect(shown(snap)).toMatchObject({ done: 2 });
    expect([tap(0), tap(1)]).toEqual([0, 0]);
  });

  it('describes a habit by its week or its goal', () => {
    const model = buildModel(snapshot([habit('a', { rule: 'per_week', perWeek: 3 }), habit('b', { rule: 'daily' }, { goalId: 'g' }), habit('c', { rule: 'daily' })], [['a', '2026-11-16', 1]]));
    expect(model.habits.map(todaySub)).toEqual(['1 of 3 this week', 'Fitness', 'Ongoing']);
  });
});

describe('week by week', () => {
  it('averages the habits and finds the longest streak', () => {
    const week: [string, string, number][] = [16, 17, 18].map((d) => ['a', `2026-11-${d}`, 1]);
    const model = buildModel(snapshot([habit('a', { rule: 'per_week', perWeek: 3 }), habit('b', { rule: 'per_week', perWeek: 3 })], week));
    const strip = weekByWeek(model);
    expect(strip).toHaveLength(model.weeks.length);
    expect(strip[model.weekNumber - 1]).toBe(0.5);
    expect(strip[model.weekNumber]).toBeNull();
    expect(longestStreak(buildModel(snapshot([habit('b', { rule: 'daily' })])))).toBeNull();
    const daily = buildModel(snapshot([habit('b', { rule: 'daily' })], week.map(([, d, v]) => ['b', d, v])));
    expect(longestStreak(daily)?.habit.id).toBe('b');
  });
});
