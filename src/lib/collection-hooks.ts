import type { OutboxOp } from '@/lib/db/outbox';
import type { ImportedCollection } from '@/lib/library-file';

/**
 * Where merging duplicates and importing a library meet collections (reading lists).
 * Both do nothing while the app has no collections.
 */

/**
 * `keepId` takes the places `dropIds` had in collections (web: `collectionReplace`). Change the local
 * copy here and return the writes to queue: they go out after the survivor's patch and before the
 * deletes, or the places would go with the deleted copies.
 */
export async function moveCollectionPlaces(dropIds: readonly string[], keepId: string): Promise<OutboxOp[]> {
  void dropIds;
  void keepId;
  return [];
}

/** Collections from an export file, once its articles are in the library; ids are the ones they have here (web: `importCollections`). */
export async function restoreCollections(collections: readonly ImportedCollection[]): Promise<void> {
  void collections;
}
