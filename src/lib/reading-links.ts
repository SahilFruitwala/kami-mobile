import type { HabitLinkEvent, LinkEvent } from '@/lib/api/reading-links';

/** One line under the progress card: something a book update did, or could do. */
export type LinkNotice = { kind: 'applied' | 'suggested'; event: LinkEvent };

const amountOf = (e: HabitLinkEvent) => (e.unit === 'pages' ? `${e.delta} page${e.delta === 1 ? '' : 's'}` : `${e.delta}%`);

export function describeNotice({ kind, event: e }: LinkNotice): string {
  if (e.kind === 'milestone') {
    return kind === 'applied' ? `Marked “${e.milestoneTitle}” done — you finished ${e.label}.` : `You finished ${e.label}. Mark “${e.milestoneTitle}” done?`;
  }
  return kind === 'applied' ? `Ticked “${e.habitName}” — ${amountOf(e)} of ${e.label} today.` : `Count ${amountOf(e)} of ${e.label} toward “${e.habitName}” today?`;
}

