import { addDays, dayDate, daysBetween, endDate, groupByDay, lastUsedDay, parseIsoDate } from '@/lib/trip-days';

describe('trip date math', () => {
  it('rejects impossible dates', () => {
    expect(parseIsoDate('2027-02-30')).toBeNull();
    expect(parseIsoDate('2027-2-3')).toBeNull();
    expect(parseIsoDate('2028-02-29')).not.toBeNull();
  });
  it('derives day dates in UTC across month ends', () => {
    expect(dayDate('2027-01-30', 3)).toBe('2027-02-02');
    expect(dayDate(null, 3)).toBeNull();
    expect(endDate('2027-03-28', 5)).toBe('2027-04-01');
  });
  it('counts inclusive days', () => {
    expect(daysBetween('2027-05-14', '2027-05-17')).toBe(4);
    expect(daysBetween('2027-05-17', '2027-05-14')).toBeNull();
  });
  it('shifts dates', () => {
    expect(addDays('2027-12-31', 1)).toBe('2028-01-01');
    expect(addDays('nope', 1)).toBe('nope');
  });
});

describe('itinerary grouping', () => {
  const item = (id: string, dayIndex: number, slot: 'morning' | 'evening', sort = 0) => ({ id, dayIndex, slot, sort });
  it('groups by day and orders by slot then sort', () => {
    const days = groupByDay([item('c', 0, 'evening'), item('a', 0, 'morning', 1), item('b', 0, 'morning', 0), item('x', 5, 'morning')], 2);
    expect(days.map((d) => d.map((i) => i.id))).toEqual([['b', 'a', 'c'], []]);
  });
  it('finds the last used day', () => {
    expect(lastUsedDay([])).toBe(-1);
    expect(lastUsedDay([{ dayIndex: 2 }, { dayIndex: 4 }])).toBe(4);
  });
});
