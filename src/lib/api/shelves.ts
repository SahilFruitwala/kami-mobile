import { http, IMPORT_TIMEOUT_MS, orNull, seg } from './client';
import type { BookCsvSource, GoodreadsBook } from '@/lib/goodreads';
import type { ImportMovie } from '@/lib/import/types';
import type { PlaceTab } from '@/lib/places';
import type { LinkOutcome } from './reading-links';
import type { EpisodeRow, ImportMoviesResult, ItemStatus, ShelfCard, ShelfDetail, ShelfDuplicate, ShelfTab, ShelfType, ShowSeasons } from './types';

export type NewShelfItem = {
  title: string;
  notes?: string;
  link?: string;
  imageUrl?: string;
  metadata?: Record<string, string>;
  status?: 'to_try' | 'done';
};

/** `PATCH /api/shelves/book/:id` — mirrors web `bookEditBody`. A field left out is left alone; null clears it. */
export type BookEdit = Partial<{
  title: string;
  author: string | null;
  publishYear: number | null;
  overview: string | null;
  pageCount: number | null;
  imageUrl: string | null;
}>;

/** `PATCH /api/shelves/{place,restaurant}/:id` — mirrors web `placeEditBody`; same rules as `BookEdit`. */
export type PlaceEdit = Partial<
  { title: string } & Record<'address' | 'cuisine' | 'price' | 'rating' | 'notes' | 'link' | 'imageUrl', string | null>
>;

export type BookProgress = { mode: 'pages'; currentPage: number; pageCount: number } | { mode: 'percent'; percent: number };

/** What a write did for linked habits; older servers answer with nothing. */
type LinksResult = { links?: LinkOutcome } | undefined;

const shelf = (type: ShelfType) => `/api/shelves/${seg(type)}`;
const item = (type: ShelfType, id: string) => `${shelf(type)}/${seg(id)}`;
const book = (id: string) => `/api/shelves/book/${seg(id)}`;
const show = (id: string) => `/api/shelves/tv/${seg(id)}`;

export const shelvesApi = {
  /** An older server leaves out the shelves it doesn't know. */
  counts: () => http.get<Partial<Record<ShelfTab, number>>>('/api/shelves/counts'),
  list: (type: ShelfType, opts: { status?: ItemStatus; query?: string; limit?: number; offset?: number } = {}) =>
    http.get<ShelfCard[]>(shelf(type), { status: opts.status, q: opts.query || undefined, limit: opts.limit, offset: opts.offset }),
  get: (type: ShelfType, id: string) => orNull(http.get<ShelfDetail>(item(type, id))),
  add: (type: ShelfType, input: NewShelfItem) =>
    http.post<{ id: string; listId: string; type: ShelfType; status: ItemStatus }>(shelf(type), input),
  duplicates: (type: ShelfType, title: string, tmdbId?: string) =>
    http.get<ShelfDuplicate[]>(`${shelf(type)}/duplicates`, { title, tmdbId }),
  setStatus: (type: ShelfType, id: string, status: ItemStatus) =>
    http.patch<{ id: string; type: ShelfType; status: ItemStatus; links?: LinkOutcome }>(item(type, id), { status }),
  remove: (type: ShelfType, id: string) => http.delete<{ deleted: boolean }>(item(type, id)),

  books: {
    /** Edit a book's record: title, author, year, synopsis, page count, cover. */
    update: (id: string, fields: BookEdit) => http.patch<{ id: string; type: ShelfType }>(item('book', id), fields),
    /** Fill a missing synopsis from Open Library (saved, so it is looked up once). */
    fillOverview: (id: string) => http.post<{ overview: string | null }>(`${book(id)}/overview`),
    setProgress: (id: string, progress: BookProgress) =>
      http.put<{ status: ItemStatus; percent: number; links: LinkOutcome }>(`${book(id)}/progress`, progress),
    /** Bulk-add books from a parsed Goodreads / StoryGraph export; skips ones already shelved. */
    importBooks: (source: BookCsvSource, books: GoodreadsBook[]) =>
      http.post<{ imported: number; skipped: number }>('/api/shelves/book/import', { source, books }),
    fillPageCount: (id: string) => http.post<{ pageCount: number | null }>(`${book(id)}/page-count`),
  },

  movies: {
    /** Add films from a Letterboxd export (up to 100 a request here). Ones on the shelf are skipped untouched. */
    importMovies: (movies: ImportMovie[], opts: { dryRun?: boolean } = {}) =>
      http.post<ImportMoviesResult>('/api/shelves/movie/import', { movies, dryRun: opts.dryRun }, undefined, IMPORT_TIMEOUT_MS),
  },

  places: {
    /** Edit a place or restaurant: name, address, notes, link, image and so on. */
    update: (type: PlaceTab, id: string, fields: PlaceEdit) => http.patch<{ id: string; type: PlaceTab }>(item(type, id), fields),
  },

  tv: {
    seasons: (id: string) => http.get<ShowSeasons>(`${show(id)}/seasons`),
    episodes: (id: string, season: number) => http.get<EpisodeRow[]>(`${show(id)}/seasons/${seg(season)}`),
    /** `watched` is how it should end up, so two people ticking at once agree. Older servers ignore it and flip. */
    toggleEpisode: (id: string, season: number, number: number, watched: boolean) =>
      http.post<{ watched: boolean; links?: LinkOutcome }>(`${show(id)}/episodes/toggle`, { season, number, watched }),
    setSeasonWatched: (id: string, season: number, numbers: number[], watched: boolean) =>
      http.put<LinksResult>(`${show(id)}/seasons/${seg(season)}`, { numbers, watched }),
    setWatched: (id: string, watched: boolean) => http.put<LinksResult>(`${show(id)}/watched`, { watched }),
  },
};
