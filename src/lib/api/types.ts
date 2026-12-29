/**
 * Request/response contracts shared with the KAMI web API.
 * Mirrors `../kami/src/lib/api/types.ts`, `src/lib/store.ts` and `src/lib/article-types.ts` — keep in sync.
 */
import type { Collection } from '@/lib/collections';
import type { ItemShelf } from '@/lib/shelf-sharing';

export type HighlightColorId = 'vermilion' | 'bamboo' | 'sumi';
export const HIGHLIGHT_NOTE_MAX = 1000;

export type Highlight = {
  id: string;
  text: string;
  note: string;
  createdAt: number;
  color: HighlightColorId;
};

export type Folder = { id: string; name: string };

export type ArticleSource = 'blog' | 'x';

export type Article = {
  url: string;
  canonicalUrl: string;
  title: string;
  author: string;
  siteName: string;
  published: string | null;
  excerpt: string;
  contentHtml: string;
  wordCount: number;
  readingMinutes: number;
  source: ArticleSource;
  heroImage: string | null;
};

/** Where a saved copy is in the server's Tidy lifecycle (web `tidy-state.ts`). */
export type TidyState = 'pending' | 'tidied' | 'skipped' | 'failed' | 'restored';

export type ExtractOutcome = { ok: true; article: Article } | { ok: false; error: string };

export type LibraryItem = {
  id: string;
  url: string;
  canonicalUrl: string;
  title: string;
  author: string;
  siteName: string;
  source: ArticleSource;
  wordCount: number;
  readingMinutes: number;
  excerpt: string;
  contentHtml: string;
  heroImage: string | null;
  published: string | null;
  savedAt: number;
  archived: boolean;
  tags: string[];
  folderId: string | null;
  highlights: Highlight[];
  favorited: boolean;
  note: string;
  /** Server-owned. Absent on rows saved before the server reported it. */
  tidyState?: TidyState;
  /** Server-owned: an Original copy exists and can be restored. */
  hasOriginal?: boolean;
};

export type TagOp =
  | { op: 'add'; tag: string }
  | { op: 'remove'; tag: string }
  | { op: 'rename'; from: string; to: string };

export type HighlightOp =
  | { op: 'add'; highlight: Highlight }
  | { op: 'remove'; id: string }
  | { op: 'update'; id: string; color?: HighlightColorId; note?: string };

export type LibrarySnapshot = {
  library: LibraryItem[];
  folders: Folder[];
  /** Missing from servers and copies from before collections existed. */
  collections?: Collection[];
};

/** Keyset cursor into the `saved_at DESC, id DESC` ordering. */
export type LibraryCursor = { savedAt: number; id: string };

export type LibraryPage = {
  library: LibraryItem[];
  /** Full folder list on the first page; empty on follow-ups. */
  folders: Folder[];
  nextCursor: LibraryCursor | null;
  /** Total article count — first page only. */
  total: number | null;
  /** Every collection, on the first page only. Missing from older servers. */
  collections?: Collection[];
  /** First page only: the next few unread Up Next articles that this page doesn't have. */
  queued?: LibraryItem[];
};

export const LIBRARY_BOOT_LIMIT = 100;
/** The most the server gives per page: for the pages after the first, which nobody is waiting to see. */
export const LIBRARY_PAGE_MAX = 200;

/** `POST /api/library/save`: `existed` = already in the library; the stored row is returned. Keep in sync with web. */
export type SaveUrlResult = { ok: true; item: LibraryItem; existed: boolean } | { ok: false; error: string };

/** `added` text, found `none`, `already` done, or `partial`: some images still to go. Keep in sync with web. */
export type ImageTextResult = { item: LibraryItem; status: 'added' | 'none' | 'already' | 'partial' };

/** `POST /api/library/bulk`. `url` values are the addresses as sent; an older server leaves the optional fields out. */
export type BulkSaveLinksResult = {
  saved: LibraryItem[];
  /** Already in the library, and left as they were. */
  skipped: string[];
  /** Not saved. `retry` when sending the same address again could work. */
  errors: { url: string; error: string; retry?: boolean }[];
  /** Saved (so in `saved` too), but only as a link: the page's text couldn't be read. */
  unread?: { url: string; reason: string }[];
};

/** One row of `POST /api/library/import-links` (web `importLinkSchema`). */
export type ImportLink = {
  url: string;
  title?: string;
  author?: string;
  tags?: string[];
  archived?: boolean;
  favorited?: boolean;
  /** Epoch milliseconds. */
  savedAt?: number;
  contentHtml?: string;
  folderName?: string;
  highlights?: { text: string; note?: string; createdAt?: number }[];
};

export type ImportLinksResult = {
  /** Rows added (with `dryRun`: rows that would be). */
  imported: number;
  /** Already in the library, or repeated within the request. Left untouched. */
  skipped: number;
  /** Rows that can't be saved (invalid, private or non-http addresses). */
  errors: { url: string; error: string }[];
  /** Soft problems that didn't stop a row (e.g. folder cap reached). */
  warnings: string[];
};

/* ---------- Shelves ---------- */

export type ImportMoviesResult = {
  /** Films added (with `dryRun`: films that would be). */
  imported: number;
  /** Already on the shelf, or repeated within the request. Left untouched. */
  skipped: number;
  /** Films TMDB couldn't place; not imported. */
  unmatched: number;
  /** Up to 25 of the unmatched titles, for display. */
  unmatchedTitles: string[];
};

export type ShelfTab = 'movie' | 'tv' | 'book' | 'wishlist' | 'place' | 'restaurant';
export type ShelfType = ShelfTab;
/** Server enum. Note: the old mock used planned/active. */
export type ItemStatus = 'to_try' | 'in_progress' | 'done' | 'abandoned';

export type ShelfCard = {
  id: string;
  type: ShelfType;
  title: string;
  imageUrl: string | null;
  status: ItemStatus;
  subtitle: string | null;
  overview: string | null;
  year: number | null;
  tmdbId?: number | null;
  createdAt: number;
  completedAt: number | null;
  episodesWatched: number | null;
  totalEpisodes: number | null;
  lastEpisode: string | null;
  /** Books only — 0–100. */
  progressPercent: number | null;
};

/** Columns every shelf row has (web `shelfBase()`, dates as ISO strings). */
type ShelfRowBase = {
  id: string;
  listId: string;
  title: string;
  normalizedTitle: string | null;
  notes: string | null;
  link: string | null;
  imageUrl: string | null;
  status: ItemStatus;
  groupName: string | null;
  extraMetadata: Record<string, string>;
  addedBy: string;
  createdAt: string;
  completedAt: string | null;
};

export type MovieRow = ShelfRowBase & { releaseYear: number | null; overview: string | null; tmdbId: number | null };
export type ShowRow = ShelfRowBase & {
  releaseYear: number | null;
  overview: string | null;
  tmdbId: number | null;
  episodesWatched: number;
  lastEpisode: string | null;
  totalEpisodes: number | null;
};
export type BookRow = ShelfRowBase & {
  author: string | null;
  publishYear: number | null;
  overview: string | null;
  currentPage: number | null;
  pageCount: number | null;
  progressPercent: number;
};
export type WishlistRow = ShelfRowBase & { price: string | null; description: string | null; source: string | null };
export type PlaceRow = ShelfRowBase & {
  address: string | null;
  rating: string | null;
  price: string | null;
  kind: string | null;
  latitude: string | null;
  longitude: string | null;
};
export type RestaurantRow = PlaceRow & { cuisine: string | null };

export type PlaceDetail = { type: 'place'; item: PlaceRow } | { type: 'restaurant'; item: RestaurantRow };

/** `GET /api/shelves/:type/:id` (web `ShelfDetail`). */
export type ShelfDetail = {
  /** The shared shelf it is on; null on a personal one, missing from servers before shared shelves. */
  shelf?: ItemShelf | null;
} & (
  | { type: 'movie'; item: MovieRow; genres: string[] }
  | { type: 'tv'; item: ShowRow; genres: string[]; episodesTicked: number }
  | { type: 'book'; item: BookRow; genres: string[] }
  | { type: 'wishlist'; item: WishlistRow }
  | PlaceDetail
);

export type ShelfDuplicate = { id: string; title: string; status: string };

export type EpisodeRow = { season: number; number: number; title: string; airDate: string | null; watched: boolean };
export type SeasonRow = { season: number; name: string; episodeCount: number; watchedCount: number };
export type ShowSeasons = { seasons: SeasonRow[]; hasTmdb: boolean; watchedTotal: number; unmatched: number };

export type LookupResult = { title: string; imageUrl?: string; link?: string; metadata: Record<string, string> };
/** Lookup providers that need a server key; the UI hides the ones that are off. */
export type LookupStatus = { places: boolean };
/** One Google Places hit. Shown while adding and never stored: Google lets apps keep only the place ID. */
export type PlaceResult = {
  placeId: string;
  name: string;
  address: string | null;
  /** "Ramen restaurant", "Museum". */
  kind: string | null;
  /** Third-party data providers Google requires to be credited. */
  attributions: { provider: string; uri: string | null }[];
};
export type WatchProvider = { name: string; logo?: string };
export type CountryWatch = { code: string; name: string; streaming: WatchProvider[]; rent: WatchProvider[]; link?: string };
