import type { NewShelfItem } from '@/lib/api/shelves';
import type { EpisodeRow, ItemStatus, ShelfCard, ShelfTab } from '@/lib/api/types';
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

// Sort orders: keep in sync with web `media-shelf-view.tsx`, which sorts on the client too.
export type ShelfSort = 'status' | 'title' | 'year' | 'added';

/** The orders a shelf offers (places have no year). */
export const shelfSorts = (tab: ShelfTab): ShelfSort[] => (isPlaceTab(tab) ? ['status', 'title', 'added'] : ['status', 'title', 'year', 'added']);

/** A remembered order, or the default. */
export const parseShelfSort = (tab: ShelfTab, stored: string | null): ShelfSort => shelfSorts(tab).find((s) => s === stored) ?? 'status';

const STATUS_ORDER: ItemStatus[] = ['in_progress', 'to_try', 'done', 'abandoned'];

/** The server only lists newest first, so any other order is right only with the whole shelf in hand. */
export const sortNeedsAll = (sort: ShelfSort, status: ItemStatus | null) => sort === 'title' || sort === 'year' || (sort === 'status' && status === null);

/** `items` come newest first, and stay so within a tie. No year goes last. */
export function sortShelf(items: ShelfCard[], sort: ShelfSort, status: ItemStatus | null): ShelfCard[] {
  if (sort === 'title') return [...items].sort((a, b) => a.title.localeCompare(b.title));
  if (sort === 'year') return [...items].sort((a, b) => (b.year ?? 0) - (a.year ?? 0));
  if (sort === 'added') return [...items].sort((a, b) => b.createdAt - a.createdAt);
  return status === null ? STATUS_ORDER.flatMap((s) => items.filter((i) => i.status === s)) : items;
}

/** The most rows the server gives per request (web `shelfListQuery`). */
export const SHELF_MAX_PAGE = 200;

/** Every row of a shelf, page by page. All or nothing: a page that fails fails the lot. */
export async function loadWholeShelf(
  fetchPage: (page: { limit: number; offset: number }) => Promise<ShelfCard[]>,
  signal?: AbortSignal,
): Promise<ShelfCard[]> {
  const byId = new Map<string, ShelfCard>();
  for (let offset = 0; ; offset += SHELF_MAX_PAGE) {
    const page = await fetchPage({ limit: SHELF_MAX_PAGE, offset });
    if (signal?.aborted) throw new Error('Cancelled');
    const before = byId.size;
    // Something added between two pages pushes a row onto both.
    for (const item of page) byId.set(item.id, item);
    if (page.length < SHELF_MAX_PAGE || byId.size === before) return [...byId.values()];
  }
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
