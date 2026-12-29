import { compassApi, type CompassHabit, type CompassSnapshot } from '@/lib/api/compass';
import { canSetStart, dueBounds, goalBody, habitPatchBody, newHabitBody, startBounds, startMovesLater, type HabitDraft } from '@/lib/compass/drafts';

const mockFetch = jest.fn();
jest.mock('expo/fetch', () => ({ fetch: (...args: unknown[]) => mockFetch(...args) }));

const TODAY = '2026-12-16';

describe('milestone due dates', () => {
  const snap = { quarter: { year: 2026, quarter: 4 }, weekStart: 1, rhythm: { next: { quarter: { year: 2027, quarter: 1 }, goalCount: 0 } } } as CompassSnapshot;

  it('stay within the weeks of the goal’s quarter', () => {
    expect(dueBounds(snap, false)).toEqual({ min: '2026-09-28', max: '2026-12-27' });
    expect(dueBounds(snap, true)).toEqual({ min: '2026-12-28', max: '2027-03-28' });
    expect(dueBounds({ ...snap, weekStart: 0 }, false)).toEqual({ min: '2026-09-27', max: '2026-12-26' });
  });

  it('are sent whether set, cleared or untouched', async () => {
    mockFetch.mockResolvedValue({ status: 204, ok: true, headers: { get: () => null }, json: async () => undefined });
    const input = goalBody({
      name: ' AWS ',
      why: ' ',
      color: 'teal',
      milestones: [
        { id: 'set', title: 'Exam', weight: 'L', dueOn: '2026-12-20' },
        { id: 'cleared', title: 'Labs', weight: 'S', dueOn: null },
        { title: ' New ', weight: 'M', dueOn: '2026-12-27' },
        { title: '  ', weight: 'M', dueOn: '2026-12-27' },
      ],
    });
    await compassApi.updateGoal('g1', input);
    const [url, init] = mockFetch.mock.calls[0];
    expect(`${init.method} ${new URL(url).pathname}`).toBe('PATCH /api/compass/goals/g1');
    expect(JSON.parse(init.body)).toEqual({
      name: 'AWS',
      why: null,
      color: 'teal',
      milestones: [
        { id: 'set', title: 'Exam', weight: 'L', dueOn: '2026-12-20' },
        { id: 'cleared', title: 'Labs', weight: 'S', dueOn: null },
        { title: 'New', weight: 'M', dueOn: '2026-12-27' },
      ],
    });
  });
});

describe('habit start', () => {
  const draft: HabitDraft = { name: 'Run', goalId: null, kind: 'check', target: NaN, unit: '', schedule: { rule: 'days', days: [0, 2] }, startedOn: null };
  const habit = {
    id: 'h',
    createdOn: '2026-12-01',
    addedOn: '2026-12-14',
    schedules: [
      { rule: 'daily', startsOn: '2026-11-30' },
      { rule: 'days', days: [0, 2], startsOn: '2026-12-14' },
    ],
  } as CompassHabit;

  it('reaches back eight weeks and never forward', () => {
    expect(startBounds(TODAY)).toEqual({ min: '2026-10-21', max: TODAY });
  });

  it('can be set when adding, then moved for a week', () => {
    expect(canSetStart(null, TODAY)).toBe(true);
    expect(canSetStart({ addedOn: '2026-12-10' }, TODAY)).toBe(true);
    expect(canSetStart({ addedOn: '2026-12-09' }, TODAY)).toBe(false);
    // A server that doesn't say when it was added.
    expect(canSetStart({} as CompassHabit, TODAY)).toBe(false);
  });

  it('is sent for a new habit only when it is not today', () => {
    expect(newHabitBody(draft, TODAY)).toEqual({ name: 'Run', goalId: null, kind: 'check', target: null, unit: null, schedule: { rule: 'days', days: [0, 2] } });
    expect(newHabitBody({ ...draft, startedOn: TODAY }, TODAY)).not.toHaveProperty('startedOn');
    expect(newHabitBody({ ...draft, startedOn: '2026-12-01' }, TODAY)).toMatchObject({ startedOn: '2026-12-01' });
  });

  it('is sent for an existing habit only when moved', () => {
    expect(habitPatchBody(draft, habit)).toEqual({ name: 'Run', goalId: null, kind: 'check', target: null, unit: null });
    expect(habitPatchBody({ ...draft, startedOn: habit.createdOn }, habit)).not.toHaveProperty('startedOn');
    expect(habitPatchBody({ ...draft, startedOn: '2026-11-20' }, habit)).toMatchObject({ startedOn: '2026-11-20' });
  });

  it('leaves an unchanged schedule out of the patch', () => {
    expect(habitPatchBody(draft, habit)).not.toHaveProperty('schedule');
    expect(habitPatchBody({ ...draft, schedule: { rule: 'days', days: [0, 3] } }, habit)).toMatchObject({ schedule: { rule: 'days', days: [0, 3] } });
    expect(habitPatchBody({ ...draft, schedule: { rule: 'per_week', perWeek: 2 } }, habit)).toHaveProperty('schedule');
  });

  it('asks first only when check-ins would be lost', () => {
    expect(startMovesLater({ startedOn: '2026-12-02' }, habit)).toBe(true);
    expect(startMovesLater({ startedOn: '2026-11-20' }, habit)).toBe(false);
    expect(startMovesLater({ startedOn: null }, habit)).toBe(false);
  });
});
