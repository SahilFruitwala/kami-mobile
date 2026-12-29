import type { ContributionInput, HabitLinkEvent, LinkEvent } from '@/lib/api/reading-links';

/** One line on a shelf page: something an update did, or could do. */
export type LinkNotice = { kind: 'applied' | 'suggested'; event: LinkEvent };

const amount = (e: HabitLinkEvent) => (e.unit === 'percent' ? `${e.delta}%` : `${e.delta} ${e.unit.slice(0, e.delta === 1 ? -1 : undefined)}`);

/** "12 pages of Dune", "1 episode of Severance"; a movie counts whole. */
const what = (e: HabitLinkEvent) => (e.unit === 'movies' ? e.label : `${amount(e)} of ${e.label}`);

/** Same wording as the web's `describeNotice`. */
export function describeNotice({ kind, event: e }: LinkNotice): string {
  if (e.kind === 'milestone') {
    const verb = e.sourceType === 'movie' ? 'watched' : 'finished';
    return kind === 'applied' ? `Marked “${e.milestoneTitle}” done — you ${verb} ${e.label}.` : `You ${verb} ${e.label}. Mark “${e.milestoneTitle}” done?`;
  }
  return kind === 'applied' ? `Ticked “${e.habitName}” — ${what(e)} today.` : `Count ${what(e)} toward “${e.habitName}” today?`;
}

/** One notice per link and day (or per milestone). */
export const eventKey = (e: LinkEvent) => (e.kind === 'habit' ? `${e.linkId}:${e.day}` : `${e.linkId}:m`);

/**
 * What "Yes" (`counted`) or "Undo" sends for a habit. Reading is an amount, negative to take it
 * back; a series or movie echoes the event's own items.
 */
export function contributionFor(e: HabitLinkEvent, counted: boolean): ContributionInput {
  if (e.unit === 'episodes' || e.unit === 'movies') return { day: e.day, items: e.items ?? [], counted };
  return { day: e.day, delta: counted ? e.delta : -e.delta, unit: e.unit };
}
