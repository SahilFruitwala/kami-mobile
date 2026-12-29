import { getDb } from '@/lib/db';

/** What to read after an article that isn't in Up Next. */

/**
 * The article after `id` in the reading queue (unarchived, newest saved
 * first; ties keep library order), wrapping to the newest. Null when `id`
 * isn't in the queue. Linear, so it is cheap enough to run as a store selector.
 *
 * Ported verbatim from web `src/lib/filter-library.ts` — keep in sync.
 */
export function nextInQueue<T extends { id: string; savedAt: number; archived: boolean }>(library: readonly T[], id: string): T | null {
  const at = library.findIndex((row) => row.id === id);
  const current = library[at];
  if (!current || current.archived) return null;
  // Sorted position: savedAt descending, then library index ascending.
  const before = (a: T, ai: number, b: T, bi: number) => a.savedAt > b.savedAt || (a.savedAt === b.savedAt && ai < bi);
  let next: T | null = null;
  let nextIdx = -1;
  let first: T | null = null;
  let firstIdx = -1;
  library.forEach((row, i) => {
    if (row.archived) return;
    if (!first || before(row, i, first, firstIdx)) {
      first = row;
      firstIdx = i;
    }
    if (before(current, at, row, i) && (!next || before(row, i, next, nextIdx))) {
      next = row;
      nextIdx = i;
    }
  });
  return next ?? first;
}

/** The next article in the inbox; null when this one is archived or the only one left. */
export async function nextInInbox(id: string): Promise<{ id: string; title: string } | null> {
  const db = await getDb();
  // The order the server lists the library in.
  const rows = await db.getAllAsync<{ id: string; title: string; savedAt: number }>(
    'SELECT id, title, saved_at AS savedAt FROM items WHERE archived = 0 ORDER BY saved_at DESC, id DESC',
  );
  const next = nextInQueue(rows.map((r) => ({ ...r, archived: false })), id);
  return next && next.id !== id ? { id: next.id, title: next.title } : null;
}
