import type { LibraryItemPatch } from '@/lib/api/library';
import { HIGHLIGHT_NOTE_MAX, type Highlight, type LibraryItem } from '@/lib/api/types';
import { applyHighlightOps, applyTagOps } from '@/lib/item-ops';

/** The server's limits (web `src/lib/library-item.ts`, `src/lib/api/schemas/library.ts`): keep in sync. It refuses a write that is over one. */
export const LIBRARY_LIMITS = { note: 2000, highlightText: 800, folders: 24, folderName: 32, opsPerPatch: 50 } as const;

/** The article itself is there. A link the server kept without its page gets this sentence as its text. */
export const hasText = (html: string) => !!html.trim() && !html.includes('Saved as a link.');

export const cleanFolderName = (name: string) => name.trim().slice(0, LIBRARY_LIMITS.folderName).trim();

/** A quote cut to what the server takes: what is left still matches the article word for word, so it can be painted. */
export function cutQuote(text: string): string {
  const max = LIBRARY_LIMITS.highlightText;
  if (text.length <= max) return text;
  const space = text.lastIndexOf(' ', max);
  // Between words, unless the language has no spaces; never through the middle of an emoji.
  if (space > max - 100) return text.slice(0, space).trimEnd();
  return text.slice(0, /[\uD800-\uDBFF]/.test(text[max - 1]) ? max - 1 : max);
}

export const cutHighlight = (h: Highlight): Highlight => ({ ...h, text: cutQuote(h.text), note: h.note.slice(0, HIGHLIGHT_NOTE_MAX) });

/** What one request can carry of a patch, and what is left for the next one. */
export function splitPatch(patch: LibraryItemPatch): [LibraryItemPatch, LibraryItemPatch | null] {
  const max = LIBRARY_LIMITS.opsPerPatch;
  const { tagOps = [], highlightOps = [] } = patch;
  const first: LibraryItemPatch = { ...patch };
  if (patch.highlights) first.highlights = patch.highlights.map(cutHighlight);
  if (tagOps.length) first.tagOps = tagOps.slice(0, max);
  if (highlightOps.length) first.highlightOps = highlightOps.slice(0, max).map((op) => (op.op === 'add' ? { ...op, highlight: cutHighlight(op.highlight) } : op));
  if (tagOps.length <= max && highlightOps.length <= max) return [first, null];
  return [
    first,
    {
      ...(tagOps.length > max ? { tagOps: tagOps.slice(max) } : {}),
      ...(highlightOps.length > max ? { highlightOps: highlightOps.slice(max) } : {}),
    },
  ];
}

/** An article after a patch, as the server applies it (web `patchLibraryItem`). */
export function withPatch<T extends LibraryItem>(item: T, { tagOps = [], highlightOps = [], ...fields }: LibraryItemPatch): T {
  const next = { ...item, ...fields };
  return { ...next, tags: applyTagOps(next.tags, tagOps), highlights: applyHighlightOps(next.highlights, highlightOps) };
}

/** The folder and tags a bulk save gave its links. They are meant for new articles only. */
export type SaveTarget = { folderId: string | null; tags: string[] };

/** Nobody has filed, marked or written anything on it. */
export const isUntouched = (i: LibraryItem) => !i.tags.length && !i.highlights.length && !i.note && !i.folderId && !i.archived && !i.favorited;

/**
 * What the reader did to an article saved here that the server's copy (`there`) doesn't have. Only ever adds to it:
 * the article may have been on the account all along, with its own tags, highlights and note.
 */
export function editsSinceSave(here: LibraryItem, there: LibraryItem, notWanted: SaveTarget | null): LibraryItemPatch | null {
  const patch: LibraryItemPatch = {};
  if (here.archived && !there.archived) patch.archived = true;
  if (here.favorited && !there.favorited) patch.favorited = true;
  if (here.note && here.note !== there.note) patch.note = here.note;
  if (here.folderId && here.folderId !== there.folderId && here.folderId !== notWanted?.folderId) patch.folderId = here.folderId;
  const known = new Set([...there.tags, ...(notWanted?.tags ?? [])].map((t) => t.toLowerCase()));
  const tags = here.tags.filter((t) => !known.has(t.toLowerCase()));
  if (tags.length) patch.tagOps = tags.map((tag) => ({ op: 'add', tag }));
  const highlights = here.highlights.map(cutHighlight).filter((h) => !there.highlights.some((x) => x.id === h.id || x.text === h.text));
  if (highlights.length) patch.highlightOps = highlights.map((highlight) => ({ op: 'add', highlight }));
  return Object.keys(patch).length ? patch : null;
}

/** The article's text with what is known about the page: never the reader's own tags, notes and so on. */
export type ArticleText = Pick<LibraryItem, 'title' | 'author' | 'siteName' | 'excerpt' | 'contentHtml' | 'wordCount' | 'readingMinutes' | 'heroImage' | 'published'>;

export const textOf = (a: ArticleText): ArticleText => ({
  title: a.title, author: a.author, siteName: a.siteName, excerpt: a.excerpt, contentHtml: a.contentHtml,
  wordCount: a.wordCount, readingMinutes: a.readingMinutes, heroImage: a.heroImage, published: a.published,
});
