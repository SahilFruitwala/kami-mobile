import { describeNotice } from '@/lib/reading-links';
import { statusLabels } from '@/lib/shelves';

const habit = { kind: 'habit', linkId: 'l', habitId: 'h', habitName: 'Read', day: '2026-11-02', delta: 12, unit: 'pages', label: 'Dune' } as const;
const milestone = { kind: 'milestone', linkId: 'l', milestoneId: 'm', milestoneTitle: 'Finish Dune', label: 'Dune' } as const;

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

describe('shelf wording', () => {
  it('calls a stopped book Paused, like the web', () => {
    expect(statusLabels('book').abandoned).toBe('Paused');
    expect(statusLabels('tv').abandoned).toBe('Dropped');
  });
});
