import type { ShelfItem, ShelfKind, ShelfStatus } from './types';

/** Route segment per shelf kind — same paths as the web app (`/shelves/movies/:id`, …). */
export const SHELF_SEGMENTS = { movie: 'movies', series: 'series', book: 'books', wishlist: 'wishlist' } as const satisfies Record<
  ShelfKind,
  string
>;
export type ShelfSegment = (typeof SHELF_SEGMENTS)[ShelfKind];

export function kindFromSegment(v: string | undefined): ShelfKind | null {
  const hit = (Object.keys(SHELF_SEGMENTS) as ShelfKind[]).find((k) => SHELF_SEGMENTS[k] === v);
  return hit ?? null;
}

/** Movies, series and books get a full detail page; wishlist items do not (same as web). */
export const hasDetail = (kind: ShelfKind): kind is Exclude<ShelfKind, 'wishlist'> => kind !== 'wishlist';

/** Status wording per shelf kind ("Watched" vs "Read" vs "Got it"), matching web `statusLabels`. */
export function statusLabels(kind: ShelfKind) {
  if (kind === 'book')
    return { active: 'Reading', abandoned: 'Abandoned', done: 'Read', planned: 'To read', markDone: 'Mark read', markPlanned: 'Mark unread' };
  if (kind === 'wishlist')
    return { active: 'In progress', abandoned: 'Dropped', done: 'Got it', planned: 'Wanted', markDone: 'Mark got it', markPlanned: 'Mark wanted' };
  return { active: 'Watching', abandoned: 'Dropped', done: 'Watched', planned: 'To watch', markDone: 'Mark watched', markPlanned: 'Mark unwatched' };
}

export const statusText = (kind: ShelfKind, status: ShelfStatus) => statusLabels(kind)[status];

export const episodeKey = (season: number, episode: number) => `${season}:${episode}`;

/** "S2 · E3" for the furthest watched episode, if any. */
export function lastEpisode(item: ShelfItem): string | null {
  let best: [number, number] | null = null;
  for (const k of item.watched ?? []) {
    const [s, e] = k.split(':').map(Number);
    if (!best || s > best[0] || (s === best[0] && e > best[1])) best = [s, e];
  }
  return best ? `S${best[0]} · E${best[1]}` : null;
}

export const totalEpisodes = (seasons: ShelfItem['seasons']) => (seasons ?? []).reduce((n, s) => n + s.episodes, 0);

/** Series status follows episode progress (web behaviour); a dropped show stays dropped. */
export function seriesStatus(watched: number, total: number, current: ShelfStatus): ShelfStatus {
  if (current === 'abandoned') return current;
  if (total > 0 && watched >= total) return 'done';
  return watched > 0 ? 'active' : 'planned';
}

export function formatDate(ts: number | undefined): string | null {
  if (ts == null) return null;
  return new Date(ts).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}
