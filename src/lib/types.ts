export type FeedEntry = {
  id: string;
  feedId: string;
  title: string;
  url: string;
  summary: string;
  publishedAt: number;
  read: boolean;
  saved: boolean;
};

export type Feed = { id: string; title: string; url: string };

export type ShelfKind = 'movie' | 'series' | 'book' | 'wishlist';
/** Mirrors the web's `to_try | in_progress | done | abandoned`. */
export type ShelfStatus = 'planned' | 'active' | 'done' | 'abandoned';

export type Season = { number: number; episodes: number };

export type ShelfItem = {
  id: string;
  kind: ShelfKind;
  title: string;
  year?: number;
  creator?: string;
  status: ShelfStatus;
  /** series: episodes watched; book: current page */
  progress?: number;
  /** series: total episodes; book: page count */
  total?: number;
  rating?: number;
  overview?: string;
  genres?: string[];
  imageUrl?: string;
  /** Reference link (TMDB, Open Library, shop page…). */
  link?: string;
  /** Personal note ("Marginalia" on web). */
  notes?: string;
  /** series: season list for the episode tracker. */
  seasons?: Season[];
  /** series: watched episode keys, `${season}:${episode}`. */
  watched?: string[];
  createdAt?: number;
  completedAt?: number;
};

export type Db = {
  feeds: Feed[];
  entries: FeedEntry[];
  shelves: ShelfItem[];
};
