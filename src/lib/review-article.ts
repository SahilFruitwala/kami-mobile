import { libraryApi } from '@/lib/api/library';
import { getItem, upsertItems } from '@/lib/db/items';
import { itemIdsWithPendingWrites } from '@/lib/db/outbox';

/**
 * Make sure an article the server suggested is on this device, so the reader can open it: the
 * oldest articles are the last to sync. False when it no longer exists. Throws when it can't be fetched.
 */
export async function ensureArticle(id: string): Promise<boolean> {
  if (await getItem(id)) return true;
  // Missing here but with a write still waiting: it was deleted on this device. Don't bring it back.
  if ((await itemIdsWithPendingWrites()).has(id)) return false;
  const stored = await libraryApi.items.get(id);
  if (!stored) return false;
  await upsertItems([{ ...stored, pending: false }]);
  return true;
}
