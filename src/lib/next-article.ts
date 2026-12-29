import { getDb } from '@/lib/db';

/**
 * The article to read after `id` when that isn't in Up Next: the one after it in the inbox (newest saved first), wrapping
 * to the newest. Null when `id` is archived or the only one left. Same rule as the web's `nextInQueue`
 * (`../kami/src/lib/filter-library.ts`), asked of the database.
 */
export async function nextInInbox(id: string): Promise<{ id: string; title: string } | null> {
  const db = await getDb();
  const here = await db.getFirstAsync<{ savedAt: number }>('SELECT saved_at AS savedAt FROM items WHERE id = ? AND archived = 0', id);
  if (!here) return null;
  // The order the server lists the library in: newest first, ties by id.
  const first = (where: string, ...args: (string | number)[]) =>
    db.getFirstAsync<{ id: string; title: string }>(`SELECT id, title FROM items WHERE archived = 0 ${where} ORDER BY saved_at DESC, id DESC LIMIT 1`, ...args);
  const next = (await first('AND (saved_at, id) < (?, ?)', here.savedAt, id)) ?? (await first(''));
  return next && next.id !== id ? { id: next.id, title: next.title } : null;
}
