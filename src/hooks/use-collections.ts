import { useDbQuery } from '@/hooks/use-library';
import { indexById, nextInCollection, upNextOf, viewCollection, type Collection, type CollectionView } from '@/lib/collections';
import type { DbTable } from '@/lib/db';
import { listCollections } from '@/lib/db/collections';
import { listItemsById, type ItemSummary } from '@/lib/db/items';
import { serverReady } from '@/lib/server-ready';
import { lastSyncAt } from '@/lib/sync/bootstrap';

export type CollectionPlan = CollectionView<ItemSummary> & { collection: Collection; /** Reading time left. */ minutes: number };

// 'meta' says when the first full sync is done: until then a missing row is still on its way.
const TABLES: readonly DbTable[] = ['collections', 'items', 'meta'];

/** Collections with their articles, read together so an order never shows without its rows. */
async function plansFor(collections: Collection[]): Promise<CollectionPlan[]> {
  const [items, synced] = await Promise.all([listItemsById([...new Set(collections.flatMap((c) => c.articleIds))]), lastSyncAt()]);
  const settled = !serverReady || synced !== null;
  return collections.map((collection) => {
    const view = viewCollection(collection, indexById(items), settled);
    return { ...view, collection, minutes: view.unread.reduce((n, i) => n + (i.readingMinutes || 0), 0) };
  });
}

/** Just the lists: names, order and which one is Up Next. */
export const useCollectionLists = () => useDbQuery<Collection[]>(listCollections, [], ['collections']);

/** Every collection, with what each would have the reader read next. */
export const useCollections = () => useDbQuery(async () => plansFor(await listCollections()), [], TABLES);

/** One collection; null when there is no such collection. */
export const useCollection = (id: string) =>
  useDbQuery(async () => (await plansFor((await listCollections()).filter((c) => c.id === id)))[0] ?? null, [id], TABLES);

/**
 * Up Next while it has something left to read, else null. The first sync brings its next few unread articles
 * with the first page, so `unread[0]` is right even while older ones are still arriving.
 */
export const useUpNext = () =>
  useDbQuery(
    async () => {
      const list = upNextOf(await listCollections());
      const [plan] = list ? await plansFor([list]) : [];
      return plan?.unread.length ? plan : null;
    },
    [],
    TABLES,
  );

/** Reading something from Up Next: the article to carry on with, and the list it is from. */
export const useNextInUpNext = (articleId: string) =>
  useDbQuery(
    async () => {
      const list = upNextOf(await listCollections());
      if (!list?.articleIds.includes(articleId)) return null;
      const next = nextInCollection(list, indexById(await listItemsById(list.articleIds)), articleId);
      return next && { article: next, collection: list };
    },
    [articleId],
    TABLES,
  );
