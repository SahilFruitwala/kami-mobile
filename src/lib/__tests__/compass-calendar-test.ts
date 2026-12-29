import { inBounds, monthGrid, monthTitle, openingMonth, shiftMonth, spokenDay } from '@/lib/compass/calendar';

describe('month grid', () => {
  it('lines days up under the week start in use', () => {
    // 1 December 2026 is a Tuesday.
    const monday = monthGrid('2026-12', 1);
    expect(monday[0]).toEqual([null, '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']);
    expect(monday.at(-1)).toEqual(['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', null, null, null]);
    expect(monthGrid('2026-12', 0)[0].indexOf('2026-12-01')).toBe(2);
  });

  it.each(['2026-02', '2028-02', '2026-03', '2026-11', '2027-01'])('holds every day of %s once, in full weeks', (month) => {
    for (const weekStart of [0, 1] as const) {
      const weeks = monthGrid(month, weekStart);
      const days = weeks.flat().filter(Boolean);
      expect(weeks.every((w) => w.length === 7)).toBe(true);
      expect(weeks[1].every(Boolean)).toBe(true);
      expect(days).toHaveLength(new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate());
      expect(new Set(days).size).toBe(days.length);
    }
  });

  it('steps across years and names things', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2027-01', -1)).toBe('2026-12');
    expect(monthTitle('2026-12')).toBe('December 2026');
    expect(spokenDay('2026-12-29')).toBe('Tuesday, December 29, 2026');
  });

  it('opens where a day can be picked', () => {
    const next = { min: '2026-12-28', max: '2027-03-28' };
    expect(openingMonth(null, '2026-12-20', next)).toBe('2026-12');
    expect(openingMonth('2027-02-03', '2026-12-20', next)).toBe('2027-02');
    expect(openingMonth('2027-06-01', '2026-12-20', next)).toBe('2027-03');
    expect([inBounds('2026-12-28', next), inBounds('2027-03-28', next), inBounds('2026-12-27', next), inBounds('2027-03-29', next)]).toEqual([true, true, false, false]);
  });
});
