import { randomUUID } from 'expo-crypto';

import { COLLECTION_LIMITS, anchorsAfter, cleanCollectionName, placesOf, type CollectionOp } from '@/lib/collections';
import { listCollections } from '@/lib/db/collections';
import { changeCollections } from '@/lib/db/outbox';
import { flushOutbox } from '@/lib/sync/outbox-runner';

/** What the collection screens do. Each shows at once and syncs through the outbox. Ported from web `src/lib/collection-actions.ts`. */

async function change(op: CollectionOp) {
  await changeCollections(op);
  void flushOutbox();
}

const find = async (id: string) => (await listCollections()).find((c) => c.id === id);

export type CreateResult = { ok: true; id: string } | { ok: false; error: string };

export async function createCollection(rawName: string): Promise<CreateResult> {
  const name = cleanCollectionName(rawName);
  if (!name) return { ok: false, error: 'Give the collection a name.' };
  if ((await listCollections()).length >= COLLECTION_LIMITS.collections) {
    return { ok: false, error: `You can keep up to ${COLLECTION_LIMITS.collections} collections.` };
  }
  const id = randomUUID();
  await change({ kind: 'collectionCreate', collection: { id, name } });
  return { ok: true, id };
}

export async function renameCollection(id: string, rawName: string) {
  const name = cleanCollectionName(rawName);
  if (name && (await find(id))?.name !== name) await change({ kind: 'collectionPatch', id, patch: { name } });
}

export const setUpNext = (id: string, upNext: boolean) => change({ kind: 'collectionPatch', id, patch: { upNext } });

export const deleteCollection = (id: string) => change({ kind: 'collectionDelete', id });

/** Add articles at the end, in the order given. `added` is how many were new to it; `full` when some did not fit. */
export async function addToCollection(id: string, articleIds: readonly string[]): Promise<{ added: number; full: boolean }> {
  const collection = await find(id);
  if (!collection) return { added: 0, full: false };
  const fresh = [...new Set(articleIds)].filter((a) => !collection.articleIds.includes(a));
  const fits = fresh.slice(0, Math.max(0, COLLECTION_LIMITS.items - collection.articleIds.length));
  if (fits.length) await change({ kind: 'collectionAdd', id, articleIds: fits });
  return { added: fits.length, full: fits.length < fresh.length };
}

/** Take an article out; the returned function puts it back where it was. */
export async function removeFromCollection(id: string, articleId: string): Promise<() => Promise<void>> {
  const place = placesOf(await listCollections(), articleId).find((p) => p.collectionId === id);
  await change({ kind: 'collectionRemove', id, articleId });
  return async () => {
    if (place && (await find(id))) await change({ kind: 'collectionAdd', id, articleIds: [articleId], after: place.after });
  };
}

/** Put an article straight after the first of `targets` still in the collection (`null` is the top), as the reader saw it. */
export async function moveInCollection(id: string, articleId: string, targets: readonly (string | null)[]) {
  const order = (await find(id))?.articleIds;
  if (!order?.includes(articleId)) return;
  for (const target of targets) {
    const after = anchorsAfter(order, articleId, target);
    if (!after) continue;
    await change({ kind: 'collectionMove', id, articleId, after });
    return;
  }
}
