import type { ReviewPack } from '@/lib/api/compass';
import { reviewGroups } from '@/lib/compass-review-groups';
import type { HabitToCheck } from '@/lib/compass/review';

const short = (id: string) => ({ habit: { id, name: `Habit ${id}` }, done: 1, target: 3 }) as HabitToCheck;
const pack: ReviewPack = {
  seasons: [{ showId: 's', title: 'Severance', season: 2, watched: 3, total: 10 }],
  paused: [
    { id: 'b', title: 'Dune', pausedOn: '2026-01-01' },
    { id: 'c', title: 'Emma', pausedOn: null },
  ],
  inbox: [{ id: 'a', title: 'Old post', savedOn: '2026-01-08' }],
};

describe('reviewGroups', () => {
  it('words each group and says where it opens', () => {
    const groups = reviewGroups([short('1')], pack, '2026-01-09');
    expect(groups.map((g) => [g.title, g.items.map((i) => `${i.target.kind}:${i.target.id} ${i.label} | ${i.note}`)])).toEqual([
      ['Habits to check', ['habit:1 Habit 1 | 1 of 3']],
      ['Seasons to finish', ['tv:s Severance | Season 2, 3 of 10']],
      ['Paused books', ['book:b Dune | Paused 8 days ago', 'book:c Emma | Paused']],
      ['Oldest in your inbox', ['article:a Old post | Saved yesterday']],
    ]);
  });

  it('keeps the habits when the server has no pack, four at most', () => {
    const groups = reviewGroups(['1', '2', '3', '4', '5'].map(short), undefined, '2026-01-09');
    expect(groups.map((g) => g.title)).toEqual(['Habits to check']);
    expect(groups[0].items).toHaveLength(4);
  });

  it('is empty when nothing has been waiting', () => {
    expect(reviewGroups([], { seasons: [], paused: [], inbox: [] }, '2026-01-09')).toEqual([]);
  });
});
