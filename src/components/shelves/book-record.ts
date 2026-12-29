/** What the book edit form compares, checks and sends. Ported from web `book-edit-dialog.tsx`; keep in sync. */
import type { BookEdit } from '@/lib/api/shelves';
import type { BookRow, LookupResult } from '@/lib/api/types';
import { changedFields } from '@/lib/changed-fields';

type EditedBook = Pick<BookRow, 'title' | 'author' | 'publishYear' | 'pageCount' | 'overview' | 'imageUrl'>;

/** The form's text fields that an Open Library record can fill in. */
export type BookText = { author: string; year: string; pages: string; overview: string; cover: string };

/** Trimmed, blank as null. */
const bookRecord = (b: EditedBook) => ({
  title: b.title.trim(),
  author: b.author?.trim() || null,
  publishYear: b.publishYear,
  pageCount: b.pageCount,
  overview: b.overview?.trim() || null,
  imageUrl: b.imageUrl?.trim() || null,
});

/** Only what was changed in the form, so edits made elsewhere to the rest are kept. */
export const bookChanges = (before: EditedBook, after: EditedBook): BookEdit => changedFields(bookRecord(before), bookRecord(after));

/** Blank is fine: it clears the cover. */
export const isCoverAddress = (cover: string) => !cover.trim() || /^https?:\/\/\S+$/i.test(cover.trim());

/** Open Library search hands back medium covers; the shelf shows them large. */
export const largeCover = (url: string) => url.replace(/^(https:\/\/covers\.openlibrary\.org\/b\/id\/\d+)-[SM]\.jpg$/, '$1-L.jpg');

/** Take a cover from an Open Library record, and fill any fields still empty. */
export function withRecord(form: BookText, { imageUrl, metadata: m }: LookupResult): BookText {
  const fill = (value: string, found: string | undefined) => (value.trim() ? value : found || value);
  return {
    author: fill(form.author, m.author),
    year: fill(form.year, m.year),
    pages: fill(form.pages, m.pages),
    overview: fill(form.overview, m.overview),
    cover: imageUrl ? largeCover(imageUrl) : form.cover,
  };
}
