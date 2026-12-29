import type { ReviewPack } from '@/lib/api/compass';
import { daysBetween, type IsoDay } from '@/lib/compass/dates';
import { agoLabel, type HabitToCheck } from '@/lib/compass/review';

export type ReviewTarget = { kind: 'habit' | 'tv' | 'book' | 'article'; id: string };
type ReviewGroup = { title: string; items: { target: ReviewTarget; label: string; note: string }[] };

const HABITS_SHOWN = 4;

/** What the weekly review suggests, worded like the web's `ReviewSuggestions`. Empty groups are left out. */
export function reviewGroups(toCheck: HabitToCheck[], pack: ReviewPack | undefined, today: IsoDay): ReviewGroup[] {
  const ago = (day: IsoDay) => agoLabel(daysBetween(day, today));
  const groups: ReviewGroup[] = [
    {
      title: 'Habits to check',
      items: toCheck.slice(0, HABITS_SHOWN).map(({ habit, done, target }) => ({ target: { kind: 'habit', id: habit.id }, label: habit.name, note: `${done} of ${target}` })),
    },
    {
      title: 'Seasons to finish',
      items: (pack?.seasons ?? []).map((s) => ({ target: { kind: 'tv', id: s.showId }, label: s.title, note: `Season ${s.season}, ${s.watched} of ${s.total}` })),
    },
    {
      title: 'Paused books',
      items: (pack?.paused ?? []).map((b) => ({ target: { kind: 'book', id: b.id }, label: b.title, note: b.pausedOn ? `Paused ${ago(b.pausedOn)}` : 'Paused' })),
    },
    {
      title: 'Oldest in your inbox',
      items: (pack?.inbox ?? []).map((a) => ({ target: { kind: 'article', id: a.id }, label: a.title, note: `Saved ${ago(a.savedOn)}` })),
    },
  ];
  return groups.filter((g) => g.items.length > 0);
}
