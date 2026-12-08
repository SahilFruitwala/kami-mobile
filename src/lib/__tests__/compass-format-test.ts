import { amount, currentRule, goalHex, scheduleLabel, shortDay, stepFor } from '@/lib/compass/format';

describe('compass format', () => {
  it('labels schedules', () => {
    expect(scheduleLabel({ rule: 'daily' })).toBe('Every day');
    expect(scheduleLabel({ rule: 'per_week', perWeek: 1 })).toBe('Once a week');
    expect(scheduleLabel({ rule: 'per_week', perWeek: 3 })).toBe('3× a week');
    expect(scheduleLabel({ rule: 'days', days: [0, 1, 2, 3, 4] })).toBe('Weekdays');
    expect(scheduleLabel({ rule: 'days', days: [5, 6] })).toBe('Weekends');
    expect(scheduleLabel({ rule: 'days', days: [0, 2] })).toBe('Mon, Wed');
  });

  it('uses the newest schedule', () => {
    const rule = currentRule({ schedules: [{ rule: 'daily', startsOn: '2026-01-01' }, { rule: 'per_week', perWeek: 2, startsOn: '2026-02-01' }] });
    expect(rule).toMatchObject({ rule: 'per_week', perWeek: 2 });
  });

  it('shortens big step counts and scales the + step to the target', () => {
    expect(amount(8000, 'steps')).toBe('8k steps');
    expect(amount(12, 'pages')).toBe('12 pages');
    expect(amount(3, null)).toBe('3');
    expect(stepFor({ target: 10000 })).toBe(1000);
    expect(stepFor({ target: 600 })).toBe(100);
    expect(stepFor({ target: 90 })).toBe(15);
    expect(stepFor({ target: 30 })).toBe(5);
    expect(stepFor({ target: 8 })).toBe(1);
    expect(stepFor({ target: null })).toBe(1);
  });

  it('names days and picks a colour per appearance', () => {
    expect(shortDay('2026-11-02')).toBe('Mon 2');
    expect(goalHex('teal', 'light')).not.toBe(goalHex('teal', 'dark'));
    expect(goalHex(null, 'light')).toBe('#8b8375');
  });
});
