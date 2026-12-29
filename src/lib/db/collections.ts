import type { Collection } from '@/lib/collections';

import { getDb, type Db } from './index';

type Row = { id: string; name: string; is_up_next: number; article_ids_json: string };

/** Every collection, oldest first, inside the caller's transaction. */
export async function readCollections(db: Db): Promise<Collection[]> {
  const rows = await db.getAllAsync<Row>('SELECT id, name, is_up_next, article_ids_json FROM collections ORDER BY position');
  return rows.map((r) => ({ id: r.id, name: r.name, isUpNext: !!r.is_up_next, articleIds: JSON.parse(r.article_ids_json) as string[] }));
}

export async function writeCollections(db: Db, list: readonly Collection[]) {
  await db.runAsync('DELETE FROM collections');
  for (const [position, c] of list.entries()) {
    await db.runAsync(
      'INSERT INTO collections (id, position, name, is_up_next, article_ids_json) VALUES (?, ?, ?, ?, ?)',
      c.id, position, c.name, c.isUpNext ? 1 : 0, JSON.stringify(c.articleIds),
    );
  }
}

/** Read, change and write back, inside the caller's transaction. */
export async function editCollections(db: Db, fn: (list: Collection[]) => Collection[]) {
  const list = await readCollections(db);
  if (list.length) await writeCollections(db, fn(list));
}

export const listCollections = async (): Promise<Collection[]> => readCollections(await getDb());
