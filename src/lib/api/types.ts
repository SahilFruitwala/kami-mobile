/**
 * Request/response contracts shared with the KAMI web API.
 * Mirrors `../kami/src/lib/api/types.ts`, `src/lib/store.ts` and `src/lib/article-types.ts` — keep in sync.
 */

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

export type LibrarySnapshot = { library: LibraryItem[]; folders: Folder[] };

/** Keyset cursor into the `saved_at DESC, id DESC` ordering. */
export type LibraryCursor = { savedAt: number; id: string };

export type LibraryPage = {
  library: LibraryItem[];
  /** Full folder list on the first page; empty on follow-ups. */
  folders: Folder[];
  nextCursor: LibraryCursor | null;
  /** Total article count — first page only. */
  total: number | null;
};

export const LIBRARY_BOOT_LIMIT = 100;

export type BulkSaveLinksResult = {
  saved: LibraryItem[];
  skipped: string[];
  errors: { url: string; error: string }[];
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

export type ShelfTab = 'movie' | 'tv' | 'book' | 'wishlist';
export type ShelfType = ShelfTab | 'restaurant' | 'place';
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

/** `GET /api/shelves/:type/:id` (web `ShelfDetail`). */
export type ShelfDetail =
  | { type: 'movie'; item: MovieRow; genres: string[] }
  | { type: 'tv'; item: ShowRow; genres: string[]; episodesTicked: number }
  | { type: 'book'; item: BookRow; genres: string[] }
  | { type: 'wishlist'; item: WishlistRow };

export type ShelfDuplicate = { id: string; title: string; status: string };

export type EpisodeRow = { season: number; number: number; title: string; airDate: string | null; watched: boolean };
export type SeasonRow = { season: number; name: string; episodeCount: number; watchedCount: number };
export type ShowSeasons = { seasons: SeasonRow[]; hasTmdb: boolean; watchedTotal: number; unmatched: number };

export type LookupResult = { title: string; imageUrl?: string; link?: string; metadata: Record<string, string> };
export type WatchProvider = { name: string; logo?: string };
export type CountryWatch = { code: string; name: string; streaming: WatchProvider[]; rent: WatchProvider[]; link?: string };
