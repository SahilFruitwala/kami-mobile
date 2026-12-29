/**
 * Library sorting and search rules. Mirrors `../kami/src/lib/filter-library.ts` and the sort labels in
 * `components/library/library-home.tsx` — keep in sync. The filtering itself runs in SQL (`listItems`).
 */
import type { LibraryItem } from '@/lib/api/types';

export type LibraryTab = 'inbox' | 'archive';
/** `none` = in no folder ("Unfiled"). */
export type FolderFilter = 'all' | 'none' | (string & {});
export type LibrarySort = 'newest' | 'oldest' | 'longest' | 'shortest' | 'title';

export const DEFAULT_SORT: LibrarySort = 'newest';
export const SORTS: readonly { id: LibrarySort; label: string }[] = [
  { id: 'newest', label: 'Newest' },
  { id: 'oldest', label: 'Oldest' },
  { id: 'longest', label: 'Longest read' },
  { id: 'shortest', label: 'Quick reads' },
  { id: 'title', label: 'Title A–Z' },
];

export const sortLabel = (sort: LibrarySort) => SORTS.find((s) => s.id === sort)?.label ?? '';

type Searchable = Pick<LibraryItem, 'title' | 'author' | 'siteName' | 'excerpt' | 'note' | 'tags' | 'highlights'>;

/** Whether the typed text appears in the article's searchable text; a phrase may run from one field into the next. */
export function matchesQuery(row: Searchable, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const hay = [row.title, row.author, row.siteName, row.excerpt, row.note, ...row.tags, ...row.highlights.flatMap((h) => [h.text, h.note])]
    .join(' ')
    .toLowerCase();
  return hay.includes(q);
}

export const hasTag = (row: Pick<LibraryItem, 'tags'>, tag: string) => row.tags.some((t) => t.toLowerCase() === tag.toLowerCase());

/**
 * `text` as a LIKE pattern (with `ESCAPE '\'`) that finds every match, and sometimes more. SQLite only
 * ignores case for A–Z, so any other letter that has a case stands for "any character".
 */
export function likePattern(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\\%_]/g, '\\$&')
    .replace(/[^\u0000-\u007f]/gu, (c) => (c.toLowerCase() === c.toUpperCase() ? c : '_'));
}
