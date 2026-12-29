/**
 * The reader's contents list. Same rules as the web's `reader-toc.tsx`: h2–h4 headings, ids by
 * position, and nothing at all when there are too few to be useful. Keep in sync.
 */

export type TocEntry = { id: string; text: string; level: number };

export const TOC_HEADINGS = 'h2, h3, h4';

/** Fewer headings than this and a contents list is just noise. */
const MIN_ENTRIES = 3;

/** A heading this far below the top of the page (px) counts as the one being read. */
export const ACTIVE_LINE = 72;

export const tocId = (index: number) => `toc-${index}`;

/** Entries for the article's headings, in document order. Blank headings are skipped but keep their number. */
export function tocEntries(headings: readonly { tagName: string; textContent: string | null }[]): TocEntry[] {
  const entries: TocEntry[] = [];
  headings.forEach((el, i) => {
    const text = el.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    if (text) entries.push({ id: tocId(i), text, level: Number(el.tagName[1]) });
  });
  return entries.length >= MIN_ENTRIES ? entries : [];
}

/** Index of the last heading at or above the line, given each heading's top; -1 before the first one. */
export function activeHeadingIndex(tops: readonly number[], line = ACTIVE_LINE): number {
  const next = tops.findIndex((top) => top > line);
  return next === -1 ? tops.length - 1 : next - 1;
}

/** How many steps each entry is indented: relative to the shallowest heading in the article. */
export function tocDepth(entries: readonly TocEntry[], entry: TocEntry): number {
  return entry.level - Math.min(...entries.map((e) => e.level));
}
