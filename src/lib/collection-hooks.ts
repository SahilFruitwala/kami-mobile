import { addToCollection, createCollection, setUpNext } from '@/lib/collection-actions';
import { applyCollectionOp, cleanCollectionName, type Collection, type CollectionOp } from '@/lib/collections';
import { notifyDbChange, transaction } from '@/lib/db';
import { listCollections, readCollections, writeCollections } from '@/lib/db/collections';
import type { ImportedCollection } from '@/lib/library-file';

/** Where merging duplicates and importing a library meet collections (reading lists). */

/**
 * `keepId` takes the places `dropIds` had in collections (web: `collectionReplace`). Changes the local
 * copy and returns the writes to queue: they go out after the survivor's patch and before the
 * deletes, or the places would go with the deleted copies.
 */
export async function moveCollectionPlaces(dropIds: readonly string[], keepId: string): Promise<CollectionOp[]> {
  const ops = await transaction(async (db) => {
    let list = await readCollections(db);
    const needed = dropIds
      .filter((from) => list.some((c) => c.articleIds.includes(from)))
      .map((from): CollectionOp => ({ kind: 'collectionReplace', from, to: keepId }));
    for (const op of needed) list = applyCollectionOp(list, op);
    if (needed.length) await writeCollections(db, list);
    return needed;
  });
  if (ops.length) notifyDbChange(['collections']);
  return ops;
}

/**
 * Collections from an export file, once its articles are in the library; ids are the ones they have here.
 * Same matching as web `importCollections`: one already here by name is added to, each stands in for only
 * one from the file, and Up Next is only set when the reader hasn't chosen one.
 */
export async function restoreCollections(imported: readonly ImportedCollection[]): Promise<void> {
  const free = await listCollections();
  const take = (matches: (c: Collection) => boolean) => {
    const at = free.findIndex(matches);
    return at === -1 ? undefined : free.splice(at, 1)[0].id;
  };
  const named = imported.map((row) => ({ ...row, name: cleanCollectionName(row.name) }));
  // Exact names first, or "weekend" could take the place "Weekend" had last time.
  const exact = named.map(({ name }) => take((c) => c.name === name));
  const ids = named.map(({ name }, i) => exact[i] ?? take((c) => c.name.toLowerCase() === name.toLowerCase()));
  for (const [i, { name, isUpNext, articleIds }] of named.entries()) {
    let id = ids[i];
    if (!id) {
      const made = await createCollection(name);
      if (!made.ok) continue;
      id = made.id;
    }
    await addToCollection(id, articleIds);
    if (isUpNext && !(await listCollections()).some((c) => c.isUpNext)) await setUpNext(id, true);
  }
}
