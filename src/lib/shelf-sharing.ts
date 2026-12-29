/**
 * Shared shelves: limits, codes, names, wording and response types.
 * Ported from web `src/lib/shelf-sharing.ts` and `activityText` in `shelf-labels.ts` — keep in sync.
 */
import type { ShelfTab } from '@/lib/api/types';
import { isPlaceTab, statusLabels } from '@/lib/shelves';

export const MAX_MEMBERS = 20;
export const MAX_SHELF_NAME = 60;

export type ShelfRole = 'owner' | 'editor';

/** How one member appears to another. Never an email, account id or picture. */
export type ShelfPerson = { name: string; isYou: boolean };

export type SharedShelfSummary = {
  id: string;
  name: string;
  type: ShelfTab;
  role: ShelfRole;
  ownerName: string;
  memberCount: number;
};

export type SharedShelfList = {
  /** Whether this person may make shared shelves. Being invited doesn't need it. */
  canCreate: boolean;
  shelves: SharedShelfSummary[];
};

export type SharedShelfDetail = SharedShelfSummary & {
  itemCount: number;
  members: (ShelfPerson & { id: string; role: ShelfRole; joinedAt: string })[];
  /** The join code. Only the owner is sent it; null for editors and when there is none. */
  code: string | null;
  /** False when the owner's sharing is switched off: only they can see the shelf. */
  sharingOn: boolean;
};

export type ShelfInvite = {
  name: string;
  type: ShelfTab;
  ownerName: string;
  memberCount: number;
  youAppearAs: string;
  /** The shelf's id if you already belong to it. */
  joinedId: string | null;
};

export type ActivityAction =
  | 'added'
  | 'completed'
  | 'abandoned'
  | 'reverted'
  | 'removed'
  | 'joined'
  | 'created'
  | 'started'
  | 'progress'
  | 'watched'
  | 'unwatched'
  | 'edited'
  | 'left'
  | 'member_removed';

export type ShelfActivity = {
  id: string;
  action: ActivityAction;
  actor: ShelfPerson;
  itemId: string | null;
  itemTitle: string | null;
  detail: string | null;
  at: string;
};

/** On an item's detail: the shared shelf it is on, or null on a personal one. */
export type ItemShelf = {
  id: string;
  name: string;
  role: ShelfRole;
  /** Null when that person's account is gone. */
  addedBy: ShelfPerson | null;
};

const NO_NAME = 'A member';

/** Crockford's base 32: no I, L, O or U, so a code survives being read aloud. */
const CODE_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const CODE_LENGTH = 16;
const CODE = new RegExp(`^[${CODE_ALPHABET}]{${CODE_LENGTH}}$`);

/** The join code in what someone typed or pasted (a code or an invite link), or null. */
export function codeFromInput(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const code = input
    .slice(input.lastIndexOf('#') + 1)
    .toUpperCase()
    .replace(/[\s-]/g, '')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1');
  return CODE.test(code) ? code : null;
}

export function formatJoinCode(code: string): string {
  return code.match(/.{1,4}/g)?.join('-') ?? code;
}

/** The code goes after the `#`: browsers don't send that part to servers or in referrers. */
export function inviteUrl(origin: string, code: string): string {
  return `${origin}/shelves/join#${code}`;
}

/** Who a shelf is shared with, from your side: "You and Bea", "You, Bea and 3 others". */
export function sharedWithText(members: ShelfPerson[]): string {
  const others = members.filter((m) => !m.isYou).map((m) => (m.name === NO_NAME ? NO_NAME.toLowerCase() : m.name));
  if (others.length === 0) return 'Only you so far';
  if (others.length === 1) return `You and ${others[0]}`;
  if (others.length === 2) return `You, ${others[0]} and ${others[1]}`;
  return `You, ${others[0]} and ${others.length - 1} others`;
}

/** Said before clearing progress that isn't only yours. */
export const sharedProgressNote = (shelfName: string) => `Everyone on “${shelfName}” shares the same progress.`;

/** "just now", "5 minutes ago", "yesterday", then a date. Spelled out: Hermes has no `Intl.RelativeTimeFormat`. */
export function activityTime(iso: string, now = Date.now()): string {
  const then = new Date(iso);
  const minutes = Math.floor((now - then.getTime()) / 60_000);
  const ago = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'} ago`;
  if (minutes < 1) return 'just now';
  if (minutes < 60) return ago(minutes, 'minute');
  if (minutes < 24 * 60) return ago(Math.floor(minutes / 60), 'hour');
  if (minutes < 2 * 24 * 60) return 'yesterday';
  if (minutes < 7 * 24 * 60) return ago(Math.floor(minutes / (24 * 60)), 'day');
  return then.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

/** "joined Mar 10, 2026", with the time when two people could be mixed up without it. */
export function joinedOn(iso: string, withTime = false): string {
  const at = new Date(iso);
  const date = { year: 'numeric', month: 'short', day: 'numeric' } as const;
  return `joined ${
    withTime
      ? at.toLocaleString(undefined, { ...date, hour: 'numeric', minute: '2-digit', second: '2-digit' })
      : at.toLocaleDateString(undefined, date)
  }`;
}

/** What a shelf of each type holds, in plain words. */
export const SHELF_THINGS: Record<ShelfTab, string> = {
  movie: 'movies',
  tv: 'series',
  book: 'books',
  wishlist: 'wishes',
  place: 'places',
  restaurant: 'restaurants',
};

/** What someone did on a shared shelf, to follow their name: "added “Dune”", "watched S1E2 of “Severance”". */
export function activityText(type: ShelfTab, entry: Pick<ShelfActivity, 'action' | 'itemTitle' | 'detail'>): string {
  const labels = statusLabels(type);
  const title = `“${entry.itemTitle ?? 'something'}”`;
  switch (entry.action) {
    case 'created':
      return 'made this shelf';
    case 'joined':
      return 'joined';
    case 'left':
      return 'left';
    case 'member_removed':
      return `removed ${entry.detail ?? 'someone'}`;
    case 'added':
      return `added ${title}`;
    case 'removed':
      return `removed ${title}`;
    case 'edited':
      return `edited ${title}`;
    case 'started':
      return `started ${title}`;
    case 'progress':
      return `reached ${entry.detail ?? 'a new page'} of ${title}`;
    case 'watched':
      return `watched ${entry.detail ?? 'some'} of ${title}`;
    case 'unwatched':
      return `cleared ${entry.detail ?? 'some'} of ${title}`;
    case 'completed':
      if (isPlaceTab(type)) return `went to ${title}`;
      return type === 'wishlist' ? `got ${title}` : `marked ${title} ${labels.done.toLowerCase()}`;
    case 'abandoned':
      return `marked ${title} ${labels.abandoned.toLowerCase()}`;
    case 'reverted':
      return `moved ${title} back to “${labels.toTry}”`;
    default:
      // A newer server may log something this app doesn't know yet.
      return `changed ${title}`;
  }
}

/* ---------- Mobile only ---------- */

/** A shelf id from a route param; anything that isn't one means your own shelf. */
export const shelfIdFrom = (v: unknown): string | undefined => (typeof v === 'string' && v.length > 0 && v.length <= 200 ? v : undefined);

/**
 * What the shelf switcher offers on one tab. Nothing about sharing shows until you have a shared
 * shelf of that type or may make one; `list` is null on a server without shared shelves.
 */
export function switcherFor(list: SharedShelfList | null | undefined, tab: ShelfTab, shelfId: string | undefined) {
  const shelves = list?.shelves.filter((s) => s.type === tab) ?? [];
  const canCreate = list?.canCreate === true;
  return { shelves, canCreate, show: shelfId != null || canCreate || shelves.length > 0 };
}

/**
 * Where to load a cover on a shared shelf. Its address may have been typed in by someone else, so it
 * goes through KAMI's image proxy and they can't see who looks (web `previewImageSrc`).
 */
export function sharedImageUrl(raw: string | null, apiUrl: string): string | null {
  if (!raw) return null;
  if (raw.startsWith('data:')) return raw;
  if (raw.startsWith('/api/img')) return `${apiUrl}${raw}`;
  return `${apiUrl}/api/img?u=${encodeURIComponent(raw)}`;
}
