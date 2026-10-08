import type { ItemStatus, ShelfTab } from '@/lib/api/types';

/** Route segment per shelf — same paths as the web app (`/shelves/movies/:id`, …). */
export const SHELF_SEGMENTS = { movie: 'movies', tv: 'series', book: 'books', wishlist: 'wishlist' } as const satisfies Record<
  ShelfTab,
  string
>;
export type ShelfSegment = (typeof SHELF_SEGMENTS)[ShelfTab];

export const SHELF_TABS: { tab: ShelfTab; label: string }[] = [
  { tab: 'movie', label: 'Movies' },
  { tab: 'tv', label: 'Series' },
  { tab: 'book', label: 'Books' },
  { tab: 'wishlist', label: 'Wishlist' },
];

export function tabFromSegment(v: string | undefined): ShelfTab | null {
  const hit = (Object.keys(SHELF_SEGMENTS) as ShelfTab[]).find((k) => SHELF_SEGMENTS[k] === v || k === v);
  return hit ?? null;
}

/** Movies, series and books get a full detail page; wishlist items do not (same as web). */
export const hasDetail = (tab: ShelfTab): tab is Exclude<ShelfTab, 'wishlist'> => tab !== 'wishlist';

/** Status wording per shelf ("Watched" vs "Read" vs "Got it"), matching web `statusLabels`. */
export function statusLabels(tab: ShelfTab) {
  if (tab === 'book')
    return { inProgress: 'Reading', abandoned: 'Abandoned', done: 'Read', toTry: 'To read', markDone: 'Mark read', markTry: 'Mark unread' };
  if (tab === 'wishlist')
    return { inProgress: 'In progress', abandoned: 'Dropped', done: 'Got it', toTry: 'Wanted', markDone: 'Mark got it', markTry: 'Mark wanted' };
  return { inProgress: 'Watching', abandoned: 'Dropped', done: 'Watched', toTry: 'To watch', markDone: 'Mark watched', markTry: 'Mark unwatched' };
}
export type StatusLabels = ReturnType<typeof statusLabels>;

export function statusText(tab: ShelfTab, status: ItemStatus): string {
  const l = statusLabels(tab);
  if (status === 'done') return l.done;
  if (status === 'in_progress') return l.inProgress;
  if (status === 'abandoned') return l.abandoned;
  return l.toTry;
}

/** Filters offered per shelf (wishlist items are never "in progress" or dropped). */
export function statusFilters(tab: ShelfTab): ItemStatus[] {
  return tab === 'wishlist' ? ['to_try', 'done'] : tab === 'movie' ? ['to_try', 'done'] : ['to_try', 'in_progress', 'done', 'abandoned'];
}

/** The filter a shelf opens on: what's next for movies, what's underway for series and books. */
export function defaultStatus(tab: ShelfTab): ItemStatus | null {
  if (tab === 'movie') return 'to_try';
  if (tab === 'tv' || tab === 'book') return 'in_progress';
  return null;
}

export function formatDate(v: string | number | null | undefined): string | null {
  if (v == null) return null;
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

export function httpUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const u = new URL(value.trim());
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.toString() : null;
  } catch {
    return null;
  }
}

/** Two-letter region from the device locale, for "where to watch" (web `guessCountry`). */
export function guessCountry(): string {
  const locale = Intl.DateTimeFormat().resolvedOptions().locale ?? '';
  const region = locale.split(/[-_]/).find((part, i) => i > 0 && /^[A-Za-z]{2}$/.test(part));
  return region ? region.toUpperCase() : 'US';
}
