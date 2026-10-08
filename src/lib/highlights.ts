import type { Highlight } from './types';

export type Range = { start: number; end: number };

/** Split a paragraph into sentence ranges that cover the whole string (trailing space included). */
export function sentenceRanges(text: string): Range[] {
  const out: Range[] = [];
  const re = /[.!?…]+["'”’)\]]*\s+/g;
  let start = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const end = m.index + m[0].length;
    if (end < text.length) {
      out.push({ start, end });
      start = end;
    }
  }
  out.push({ start, end: text.length });
  return out;
}

/** Range a highlight covers inside its block; legacy highlights without offsets cover the whole block. */
export function highlightRange(h: Pick<Highlight, 'start' | 'end'>, text: string): Range {
  const start = Math.max(0, Math.min(h.start ?? 0, text.length));
  const end = Math.max(start, Math.min(h.end ?? text.length, text.length));
  return { start, end };
}

/** Drop surrounding whitespace so stored ranges hug the words. */
export function trimRange(text: string, r: Range): Range {
  let { start, end } = r;
  while (start < end && /\s/.test(text[start])) start++;
  while (end > start && /\s/.test(text[end - 1])) end--;
  return { start, end };
}

export const overlaps = (a: Range, b: Range) => a.start < b.end && b.start < a.end;

/**
 * Cut a block into runs at every sentence and highlight edge, so each run is either wholly inside
 * a highlight or not, and maps to exactly one sentence.
 */
export function runs(text: string, sentences: Range[], marks: Range[]): Range[] {
  const cuts = new Set<number>([0, text.length]);
  for (const r of [...sentences, ...marks]) {
    cuts.add(r.start);
    cuts.add(r.end);
  }
  const sorted = [...cuts].filter((n) => n >= 0 && n <= text.length).sort((a, b) => a - b);
  const out: Range[] = [];
  for (let i = 0; i < sorted.length - 1; i++) if (sorted[i + 1] > sorted[i]) out.push({ start: sorted[i], end: sorted[i + 1] });
  return out;
}
