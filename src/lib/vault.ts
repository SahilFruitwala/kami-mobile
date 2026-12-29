import type { HighlightColorId } from '@/lib/api/types';
import type { VaultSlip } from '@/lib/db/items';
import { toVaultCsv } from '@/lib/library-file';

/**
 * Filtering, sorting, counting and exporting highlights. Ported from the web's
 * `src/components/library/vault-view.tsx` — keep in sync. The ink filter is mobile only.
 */

export type VaultSort = 'recent' | 'linked' | 'source';

/** Web's labels. "Most Linked" puts the longest notes first. */
export const VAULT_SORTS: { key: VaultSort; label: string }[] = [
  { key: 'recent', label: 'Recent Inking' },
  { key: 'linked', label: 'Most Linked' },
  { key: 'source', label: 'Source Chronology' },
];

export type VaultFilter = {
  query: string;
  ink: HighlightColorId | null;
  tag: string | null;
  author: string | null;
  notesOnly: boolean;
};

export const NO_FILTER: VaultFilter = { query: '', ink: null, tag: null, author: null, notesOnly: false };

export const isFiltered = (f: VaultFilter) => !!(f.query.trim() || f.ink || f.tag || f.author || f.notesOnly);

/** Who a passage is credited to: the author, else the site. */
export const voiceOf = (item: Pick<VaultSlip['item'], 'author' | 'siteName'>, unknown = 'Unknown hand') => item.author || item.siteName || unknown;

const sameText = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

const searchTexts = new WeakMap<VaultSlip, string>();
/** The lower-cased text a search looks in, kept so that typing doesn't rebuild it for every highlight. */
function searchText(slip: VaultSlip): string {
  let text = searchTexts.get(slip);
  if (text === undefined) {
    const { item, highlight } = slip;
    text = [highlight.text, highlight.note, item.title, item.author, item.siteName, ...item.tags].join(' ').toLowerCase();
    searchTexts.set(slip, text);
  }
  return text;
}

const COMPARE: Record<VaultSort, (a: VaultSlip, b: VaultSlip) => number> = {
  recent: (a, b) => b.highlight.createdAt - a.highlight.createdAt,
  linked: (a, b) => b.highlight.note.length - a.highlight.note.length,
  source: (a, b) => b.item.savedAt - a.item.savedAt,
};

export function filterSlips(slips: readonly VaultSlip[], filter: VaultFilter, sort: VaultSort): VaultSlip[] {
  const { ink, tag, author, notesOnly } = filter;
  const q = filter.query.trim().toLowerCase();
  return slips
    .filter((slip) => {
      const { item, highlight } = slip;
      if (ink && highlight.color !== ink) return false;
      if (tag && !item.tags.some((t) => sameText(t, tag))) return false;
      // Web compares the author alone, so picking a site from its list finds nothing there.
      if (author && !sameText(voiceOf(item), author)) return false;
      if (notesOnly && !highlight.note.trim()) return false;
      return !q || searchText(slip).includes(q);
    })
    .sort(COMPARE[sort]);
}

export type VaultCounts = {
  passages: number;
  articles: number;
  notes: number;
  /** Most used first, ignoring case; the first spelling met is the one shown. */
  tags: { tag: string; count: number }[];
  /** Most quoted first, each with one of their works. */
  authors: { name: string; work: string; count: number }[];
};

/** Counts over every highlight, whatever the filter. */
export function countSlips(slips: readonly VaultSlip[]): VaultCounts {
  const articles = new Set<string>();
  const tags = new Map<string, VaultCounts['tags'][number]>();
  const authors = new Map<string, VaultCounts['authors'][number]>();
  let notes = 0;
  for (const { item, highlight } of slips) {
    articles.add(item.id);
    if (highlight.note.trim()) notes++;
    for (const tag of item.tags) {
      const hit = tags.get(tag.toLowerCase());
      if (hit) hit.count++;
      else tags.set(tag.toLowerCase(), { tag, count: 1 });
    }
    const name = voiceOf(item);
    const voice = authors.get(name.toLowerCase());
    if (voice) voice.count++;
    else authors.set(name.toLowerCase(), { name, work: item.title, count: 1 });
  }
  const byCount = (a: { count: number }, b: { count: number }) => b.count - a.count;
  return { passages: slips.length, articles: articles.size, notes, tags: [...tags.values()].sort(byCount), authors: [...authors.values()].sort(byCount) };
}

/** "Showing 3 of 40 slips tagged #craft with notes". */
export function describeShowing(shown: number, total: number, f: VaultFilter): string {
  const q = f.query.trim();
  return [
    `Showing ${shown} of ${total} slips`,
    f.ink && `in ${f.ink}`,
    f.tag && `tagged #${f.tag}`,
    f.author && `by ${f.author}`,
    f.notesOnly && 'with notes',
    q && `matching “${q}”`,
  ]
    .filter(Boolean)
    .join(' ');
}

export const citation = ({ item, highlight }: VaultSlip) => `“${highlight.text}” — ${voiceOf(item, 'Unknown')}, ${item.title}`;

export function slipsToMarkdown(slips: readonly VaultSlip[]): string {
  const lines = slips.map(
    ({ item, highlight }) =>
      `> ${highlight.text}\n>\n> — ${voiceOf(item, 'Unknown')}, *${item.title}*${highlight.note ? `\n\nMarginalia: ${highlight.note}` : ''}`,
  );
  return `# Highlight Vault — Inked Passages\n\n${lines.join('\n\n---\n\n')}\n`;
}

/** The same columns as the CSV in Settings, in the order given. */
export const slipsToCsv = (slips: readonly VaultSlip[]) => toVaultCsv(slips.map(({ item, highlight }) => ({ ...item, highlights: [highlight] })));
