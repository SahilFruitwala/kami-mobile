import type { HabitLinkEvent } from '@/lib/api/reading-links';
import { contributionInput } from '@/lib/api/schemas/reading-links';
import { contributionFor, describeNotice } from '@/lib/reading-links';
import { statusLabels } from '@/lib/shelves';

const habit = { kind: 'habit', linkId: 'l', habitId: 'h', habitName: 'Read', day: '2026-11-02', delta: 12, unit: 'pages', label: 'Dune' } as const;
const milestone = { kind: 'milestone', sourceType: 'book', linkId: 'l', milestoneId: 'm', milestoneTitle: 'Finish Dune', label: 'Dune' } as const;

describe('describeNotice', () => {
  it('words applied and suggested habit ticks', () => {
    expect(describeNotice({ kind: 'applied', event: habit })).toBe('Ticked “Read” — 12 pages of Dune today.');
    expect(describeNotice({ kind: 'suggested', event: { ...habit, delta: 1 } })).toBe('Count 1 page of Dune toward “Read” today?');
    expect(describeNotice({ kind: 'applied', event: { ...habit, unit: 'percent', delta: 5 } })).toContain('5%');
  });

  it('words milestones', () => {
    expect(describeNotice({ kind: 'applied', event: milestone })).toBe('Marked “Finish Dune” done — you finished Dune.');
    expect(describeNotice({ kind: 'suggested', event: milestone })).toBe('You finished Dune. Mark “Finish Dune” done?');
  });
});

describe('describeNotice for series and movies', () => {
  const tv: HabitLinkEvent = { ...habit, habitName: 'Unwind', unit: 'episodes', delta: 1, items: ['2:5'], label: 'Severance' };
  const movie: HabitLinkEvent = { ...habit, habitName: 'Unwind', unit: 'movies', delta: 1, items: ['movie'], label: 'Arrival' };

  it('counts episodes, and a movie whole', () => {
    expect(describeNotice({ kind: 'applied', event: tv })).toBe('Ticked “Unwind” — 1 episode of Severance today.');
    expect(describeNotice({ kind: 'suggested', event: { ...tv, delta: 9 } })).toBe('Count 9 episodes of Severance toward “Unwind” today?');
    expect(describeNotice({ kind: 'applied', event: movie })).toBe('Ticked “Unwind” — Arrival today.');
    expect(describeNotice({ kind: 'suggested', event: movie })).toBe('Count Arrival toward “Unwind” today?');
  });

  it('finishes a series and watches a movie', () => {
    const say = (sourceType: 'tv' | 'movie', kind: 'applied' | 'suggested') => describeNotice({ kind, event: { ...milestone, sourceType, label: 'X' } });
    expect(say('tv', 'applied')).toBe('Marked “Finish Dune” done — you finished X.');
    expect(say('tv', 'suggested')).toBe('You finished X. Mark “Finish Dune” done?');
    expect(say('movie', 'applied')).toBe('Marked “Finish Dune” done — you watched X.');
    expect(say('movie', 'suggested')).toBe('You watched X. Mark “Finish Dune” done?');
  });

  it('sends an amount for reading, and the items back for a series or movie', () => {
    const cases: [HabitLinkEvent, boolean, object][] = [
      [habit, true, { day: '2026-11-02', delta: 12, unit: 'pages' }],
      [habit, false, { day: '2026-11-02', delta: -12, unit: 'pages' }],
      [{ ...habit, unit: 'percent' }, false, { day: '2026-11-02', delta: -12, unit: 'percent' }],
      [{ ...tv, delta: 2, items: ['2:5', '2:6'] }, true, { day: '2026-11-02', items: ['2:5', '2:6'], counted: true }],
      [movie, false, { day: '2026-11-02', items: ['movie'], counted: false }],
    ];
    for (const [event, counted, body] of cases) {
      expect(contributionFor(event, counted)).toEqual(body);
      expect(contributionInput.parse(body)).toEqual(body);
    }
  });
});

describe('shelf wording', () => {
  it('calls a stopped book Paused, like the web', () => {
    expect(statusLabels('book').abandoned).toBe('Paused');
    expect(statusLabels('tv').abandoned).toBe('Dropped');
  });
});
