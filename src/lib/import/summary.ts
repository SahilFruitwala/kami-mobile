import { plural } from '@/lib/format';
import type { ImportTotals } from '@/lib/library-import';

import type { LinkTotals, MovieTotals, Stopped } from './run';
import { READ_LATER_LABELS, type ParsedLetterboxd, type ParsedReadLater } from './types';

/** What the import screen says, in plain words: pure, so the counts can be checked in tests. */

export type Unmatched = { count: number; titles: string[] };

export type Preview = {
  kind: 'links' | 'films';
  title: string;
  /** Rows that would be added. */
  fresh: number;
  facts: { label: string; count: number }[];
  notes: string[];
  unmatched: Unmatched | null;
};

export type Summary = {
  title: string;
  lines: string[];
  unmatched: Unmatched | null;
};

/** " (3 already saved, 2 not usable)", leaving out the zeros. */
const counts = (parts: [number, string][]) => {
  const kept = parts.filter(([n]) => n > 0).map(([n, what]) => `${n} ${what}`);
  return kept.length ? ` (${kept.join(', ')})` : '';
};
const unmatchedOf = (t: MovieTotals): Unmatched | null => (t.unmatched ? { count: t.unmatched, titles: t.unmatchedTitles } : null);

export const tooLargeNote = (n: number) =>
  `${plural(n, 'article')} ${n === 1 ? 'is' : 'are'} too large to bring the text along, so ${n === 1 ? 'it arrives' : 'they arrive'} as ${n === 1 ? 'a link' : 'links'}.`;

export function linksPreview(parsed: ParsedReadLater, totals: LinkTotals, notes: string[]): Preview {
  return {
    kind: 'links',
    title: `Ready to import from ${READ_LATER_LABELS[parsed.source]}`,
    fresh: totals.imported,
    facts: [
      { label: 'New', count: totals.imported },
      { label: 'Already saved', count: totals.skipped + parsed.duplicates },
      { label: 'Not usable (invalid or private address)', count: parsed.invalid + totals.errors },
    ],
    notes: [
      'Links arrive as stubs: the page itself is fetched when you first open it. Paywalled or script-heavy pages stay stubs until opened or saved with the browser extension.',
      ...totals.warnings,
      ...notes,
    ],
    unmatched: null,
  };
}

export function filmsPreview(parsed: ParsedLetterboxd, totals: MovieTotals): Preview {
  return {
    kind: 'films',
    title: 'Ready to import from Letterboxd',
    fresh: totals.imported,
    facts: [
      { label: 'New', count: totals.imported },
      { label: 'Already on your shelf', count: totals.skipped + parsed.duplicates },
      { label: 'Not found on TMDB (will not import)', count: totals.unmatched },
    ],
    notes: [
      'Rated films land as watched with their rating, watched films as watched, watchlist films as to-watch. Films already on your shelf are left exactly as they are.',
    ],
    unmatched: unmatchedOf(totals),
  };
}

function stoppedLines(stopped: Stopped | undefined, one: string): string[] {
  if (!stopped) return [];
  const { reason, unsure, left } = stopped;
  return [
    reason,
    unsure ? `The connection ended before KAMI confirmed ${plural(unsure, one)}, so some of those may have been added too.` : '',
    left ? `${plural(left, one)} ${left === 1 ? 'was' : 'were'} not added.` : '',
    'Import the same file again to finish. Whatever is already there is skipped.',
  ].filter(Boolean);
}

const titleFor = (stopped: unknown) => (stopped ? 'Import stopped early' : 'Import finished');

export function linksSummary(parsed: ParsedReadLater, totals: LinkTotals, notes: string[]): Summary {
  const also = counts([
    [totals.skipped + parsed.duplicates, 'already saved'],
    [parsed.invalid + totals.errors, 'not usable'],
  ]);
  return {
    title: titleFor(totals.stopped),
    lines: [
      `Imported ${plural(totals.imported, 'link')} from ${READ_LATER_LABELS[parsed.source]}${also}.`,
      ...stoppedLines(totals.stopped, 'link'),
      ...totals.warnings,
      ...notes,
    ],
    unmatched: null,
  };
}

export function filmsSummary(parsed: ParsedLetterboxd, totals: MovieTotals): Summary {
  const also = counts([
    [totals.skipped + parsed.duplicates, 'already on your shelf'],
    [totals.unmatched, 'unmatched'],
  ]);
  return {
    title: titleFor(totals.stopped),
    lines: [
      `Imported ${plural(totals.imported, 'film')} from Letterboxd${also}.`,
      ...stoppedLines(totals.stopped, 'film'),
    ],
    unmatched: unmatchedOf(totals),
  };
}

/** A KAMI library file or OPML. */
export function librarySummary({ added, skipped, failed, notes, stopped }: ImportTotals): Summary {
  return {
    title: titleFor(stopped),
    lines: [
      `Imported ${plural(added, 'article')} (${skipped} already in your library${failed ? `, ${failed} failed` : ''}).`,
      ...notes,
      ...(stopped ? [`${stopped.replace(/\.$/, '')}. Import the same file again to carry on.`] : []),
    ],
    unmatched: null,
  };
}
