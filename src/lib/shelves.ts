import type { NewShelfItem } from '@/lib/api/shelves';
import type { EpisodeRow, ItemStatus, ShelfTab } from '@/lib/api/types';
import type { PlaceTab } from '@/lib/places';

/** Route segment per shelf — same paths as the web app (`/shelves/movies/:id`, …). */
export const SHELF_SEGMENTS = {
  movie: 'movies',
  tv: 'series',
  book: 'books',
  wishlist: 'wishlist',
  place: 'places',
  restaurant: 'restaurants',
} as const satisfies Record<ShelfTab, string>;
export type ShelfSegment = (typeof SHELF_SEGMENTS)[ShelfTab];

export const SHELF_TABS: { tab: ShelfTab; label: string }[] = [
  { tab: 'movie', label: 'Movies' },
  { tab: 'tv', label: 'Series' },
  { tab: 'book', label: 'Books' },
  { tab: 'wishlist', label: 'Wishlist' },
  { tab: 'place', label: 'Places' },
  { tab: 'restaurant', label: 'Restaurants' },
];

export function tabFromSegment(v: string | undefined): ShelfTab | null {
  const hit = (Object.keys(SHELF_SEGMENTS) as ShelfTab[]).find((k) => SHELF_SEGMENTS[k] === v || k === v);
  return hit ?? null;
}

export const isPlaceTab = (tab: ShelfTab): tab is PlaceTab => tab === 'place' || tab === 'restaurant';

/** Every shelf but the wishlist has a full detail page (same as web). */
export const hasDetail = (tab: ShelfTab): tab is Exclude<ShelfTab, 'wishlist'> => tab !== 'wishlist';

/** Status wording per shelf ("Watched" vs "Read" vs "Got it"), matching web `statusLabels`. */
export function statusLabels(tab: ShelfTab) {
  if (tab === 'book')
    return { inProgress: 'Reading', abandoned: 'Paused', done: 'Read', toTry: 'To read', markDone: 'Mark read', markTry: 'Mark unread' };
  if (tab === 'wishlist')
    return { inProgress: 'In progress', abandoned: 'Dropped', done: 'Got it', toTry: 'Wanted', markDone: 'Mark got it', markTry: 'Mark wanted' };
  if (isPlaceTab(tab))
    return { inProgress: 'In progress', abandoned: 'Skipped', done: 'Been', toTry: 'Want to go', markDone: 'Mark as been', markTry: 'Want to go again' };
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

/** Filters offered per shelf (only series and books are ever "in progress"; places can be skipped). */
export function statusFilters(tab: ShelfTab): ItemStatus[] {
  if (isPlaceTab(tab)) return ['to_try', 'done', 'abandoned'];
  return tab === 'wishlist' || tab === 'movie' ? ['to_try', 'done'] : ['to_try', 'in_progress', 'done', 'abandoned'];
}

/** The filter a shelf opens on: what's next for movies and places, what's underway for series and books. */
export function defaultStatus(tab: ShelfTab): ItemStatus | null {
  if (tab === 'movie' || isPlaceTab(tab)) return 'to_try';
  if (tab === 'tv' || tab === 'book') return 'in_progress';
  return null;
}

type AddForm = { title: string; notes: string; link: string; imageUrl: string; metadata: Record<string, string> };

/** The add form as `POST /api/shelves/:type` takes it: trimmed, with nothing sent for blank fields. */
export function toNewShelfItem(form: AddForm, status: 'to_try' | 'done'): NewShelfItem {
  const metadata = Object.fromEntries(Object.entries(form.metadata).filter(([, v]) => v.trim() !== ''));
  return {
    title: form.title.trim(),
    notes: form.notes.trim() || undefined,
    link: form.link.trim() || undefined,
    imageUrl: form.imageUrl.trim() || undefined,
    metadata: Object.keys(metadata).length ? metadata : undefined,
    status,
  };
}

/** A season's episodes with one set to `watched`, whatever it was before. */
export const withWatched = (episodes: EpisodeRow[] | undefined, number: number, watched: boolean) =>
  episodes?.map((e) => (e.number === number ? { ...e, watched } : e));

/** What to do about a shelf with nothing on it. */
export function emptyShelfHint(tab: ShelfTab): string {
  if (tab === 'place') return 'Add somewhere you want to go: a name is enough.';
  if (tab === 'restaurant') return 'Add somewhere you want to eat: a name is enough.';
  return 'Tap + to look something up and add it.';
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
