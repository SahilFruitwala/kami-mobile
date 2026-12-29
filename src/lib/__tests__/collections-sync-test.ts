/** Collections from the actions, through the local db and the outbox, to a stand-in server with the real one's rules. */
import { ApiError, NetworkError } from '@/lib/api/client';
import { collectionsApi } from '@/lib/api/collections';
import { libraryApi } from '@/lib/api/library';
import type { LibraryItem, LibraryPage } from '@/lib/api/types';
import { applyCollectionOp, type Collection, type CollectionOp } from '@/lib/collections';
import { addToCollection, createCollection, moveInCollection, removeFromCollection, setUpNext } from '@/lib/collection-actions';
import { clearAllData, getDb } from '@/lib/db';
import { listCollections } from '@/lib/db/collections';
import { countItems, getItem, getProgress, setProgress, upsertItems } from '@/lib/db/items';
import { enqueue, listFailed, nextPending, pendingCount, recordFailure, retryFailed } from '@/lib/db/outbox';
import { removeItems, setArchived } from '@/lib/library-actions';
import { syncLibrary } from '@/lib/sync/bootstrap';
import { describeOp } from '@/lib/sync/describe-op';
import { flushOutbox } from '@/lib/sync/outbox-runner';

jest.mock('expo-sqlite', () => jest.requireActual('@/lib/testing/fake-sqlite'));
jest.mock('@/lib/api/library', () => ({ libraryApi: { page: jest.fn(), saveUrl: jest.fn(), items: { upsert: jest.fn(), patch: jest.fn(), remove: jest.fn() } } }));
jest.mock('@/lib/api/collections', () => ({
  collectionsApi: Object.fromEntries(['list', 'create', 'patch', 'remove', 'add', 'move', 'removeArticle', 'replaceArticle'].map((k) => [k, jest.fn()])),
}));
jest.mock('@/lib/reader-images', () => ({ prefetchArticleImages: jest.fn(), clearImageCache: jest.fn() }));
jest.mock('@/lib/prefs', () => ({ usePrefs: { getState: () => ({ prefs: { offlineImages: false } }) } }));
let mockIds = 0;
jest.mock('expo-crypto', () => ({ randomUUID: () => `made-${++mockIds}` }));
let mockOnline = false;
jest.mock('expo-network', () => ({ getNetworkStateAsync: async () => ({ isConnected: mockOnline }) }));

const api = jest.mocked(collectionsApi);
const library = jest.mocked(libraryApi);

const item = (id: string, extra: Partial<LibraryItem> = {}): LibraryItem => ({
  id, url: `https://e.test/${id}`, canonicalUrl: `https://e.test/${id}`, title: id, author: '', siteName: '', source: 'blog',
  wordCount: 0, readingMinutes: 1, excerpt: '', contentHtml: '', heroImage: null, published: null, savedAt: 1000,
  archived: false, tags: [], folderId: null, highlights: [], favorited: false, note: '', ...extra,
});
const page = (rows: string[], extra: Partial<LibraryPage> = {}): LibraryPage => ({
  library: rows.map((id) => item(id)), folders: [], nextCursor: null, total: rows.length, ...extra,
});
const col = (id: string, articleIds: string[], isUpNext = false): Collection => ({ id, name: id, isUpNext, articleIds });

let server: { articles: string[]; collections: Collection[] };
let calls: string[];
const answer = (call: string, op: CollectionOp, needs: { list?: string; articles?: string[] } = {}) => {
  calls.push(call);
  if (needs.list && !server.collections.some((c) => c.id === needs.list)) throw new ApiError(404, 'Collection not found');
  if (needs.articles && !needs.articles.some((a) => server.articles.includes(a))) throw new ApiError(404, 'Article not found');
  server.collections = applyCollectionOp(server.collections, op).map(({ trail: _, ...c }) => c);
  return { collections: server.collections, missing: [] };
};

const online = async () => {
  mockOnline = true;
  await flushOutbox();
};
/** What the fire-and-forget flush of an action started. */
const idle = () => new Promise((r) => setTimeout(r, 5));
const lists = async () => Object.fromEntries((await listCollections()).map((c) => [c.name, c.articleIds]));
const make = async (name: string) => {
  const r = await createCollection(name);
  if (!r.ok) throw new Error(r.error);
  return r.id;
};

beforeEach(async () => {
  jest.resetAllMocks();
  mockOnline = false;
  await idle();
  await clearAllData();
  server = { articles: [], collections: [] };
  calls = [];
  // A server without the save route takes whole articles; `library-sync-test.ts` has one with it.
  library.saveUrl.mockRejectedValue(new ApiError(404, 'Not found'));
  library.items.upsert.mockImplementation(async (i) => {
    calls.push(`save ${i.id}`);
    server.articles.push(i.id);
    return i;
  });
  library.items.patch.mockImplementation(async (id) => (calls.push(`patch ${id}`), null));
  library.items.remove.mockImplementation(async (id) => void calls.push(`delete ${id}`));
  api.list.mockImplementation(async () => ({ collections: server.collections }));
  api.create.mockImplementation(async (c) => answer(`create ${c.name}`, { kind: 'collectionCreate', collection: c }));
  api.patch.mockImplementation(async (id, patch) => answer('patch collection', { kind: 'collectionPatch', id, patch }, { list: id }));
  api.add.mockImplementation(async (id, b) => answer(`add ${b.articleIds}`, { kind: 'collectionAdd', id, ...b, articleIds: b.articleIds.filter((a) => server.articles.includes(a)) }, { list: id, articles: b.articleIds }));
  api.move.mockImplementation(async (id, articleId, after) => answer(`move ${articleId}`, { kind: 'collectionMove', id, articleId, after }, { list: id }));
  api.removeArticle.mockImplementation(async (id, articleId) => answer(`take out ${articleId}`, { kind: 'collectionRemove', id, articleId }, { list: id }));
});

/** An article saved on this device and still waiting to upload. */
async function saveOffline(...ids: string[]) {
  await upsertItems(ids.map((id) => item(id)));
  for (const itemId of ids) await enqueue({ kind: 'item.upsert', itemId });
}

describe('schema', () => {
  it('migrates to version 5 and wipes collections with everything else', async () => {
    const db = await getDb();
    expect(await db.getFirstAsync('PRAGMA user_version')).toEqual({ user_version: 5 });
    await make('Weekend');
    await clearAllData();
    expect(await listCollections()).toEqual([]);
  });

  it('runs overlapping writes one after another', async () => {
    const id = await make('Weekend');
    await Promise.all([upsertItems([item('a')]), addToCollection(id, ['a']), upsertItems([item('b')]), addToCollection(id, ['b'])]);
    expect(await countItems()).toBe(2);
    expect((await lists()).Weekend.sort()).toEqual(['a', 'b']);
  });
});

describe('outbox', () => {
  it('sends collection changes in order, behind the article they need', async () => {
    await saveOffline('a', 'b');
    const id = await make('Weekend');
    await addToCollection(id, ['a', 'b']);
    await setArchived(['x'], true);
    await moveInCollection(id, 'b', [null]);
    await setUpNext(id, true);
    expect(await lists()).toEqual({ Weekend: ['b', 'a'] });
    await online();
    expect(calls).toEqual(['save a', 'save b', 'create Weekend', 'add a,b', 'patch x', 'move b', 'patch collection']);
    expect(await pendingCount()).toBe(0);
    expect(await listCollections()).toEqual(server.collections);
  });

  it('follows an article to the id the server gives it, here and in the queue', async () => {
    await saveOffline('old', 'b');
    await setProgress('old', 0.5);
    const id = await make('Weekend');
    await addToCollection(id, ['old', 'b']);
    await moveInCollection(id, 'b', [null]);
    await moveInCollection(id, 'b', ['old']);
    library.items.upsert.mockImplementationOnce(async (i) => {
      server.articles.push('new');
      // Changed while the save was on its way.
      await enqueue({ kind: 'item.delete', itemId: 'unrelated' });
      return { ...i, id: 'new' };
    });
    await online();
    expect(calls).toContain('add new,b');
    expect(api.move).toHaveBeenLastCalledWith(id, 'b', ['new', null]);
    expect(await lists()).toEqual({ Weekend: ['new', 'b'] });
    expect(await getItem('old')).toBeNull();
    expect(await getProgress('new')).toBe(0.5);
  });

  it('sends a later edit of the article under its new id too', async () => {
    await saveOffline('old');
    await recordFailure((await nextPending())!.seq, 'Boom', 1);
    await setArchived(['old'], true);
    await retryFailed();
    library.items.upsert.mockImplementationOnce(async (i) => ({ ...i, id: 'new' }));
    await online();
    expect(calls).toEqual(['patch new']);
  });

  it('a deleted article leaves its collections and the changes waiting to be sent', async () => {
    await saveOffline('a', 'b');
    const id = await make('Weekend');
    await addToCollection(id, ['a']);
    await addToCollection(id, ['b']);
    await removeItems(['a']);
    expect(await lists()).toEqual({ Weekend: ['b'] });
    await online();
    expect(calls).toEqual(['save b', 'create Weekend', 'add b']);
    expect(await lists()).toEqual({ Weekend: ['b'] });
  });

  it('an answer keeps the changes still waiting behind it', async () => {
    server = { articles: ['a', 'b'], collections: [col('c', ['a', 'b'])] };
    library.page.mockResolvedValue(page(['a', 'b'], { collections: server.collections }));
    await syncLibrary('u');
    await moveInCollection('c', 'b', [null]);
    await removeFromCollection('c', 'a');
    api.removeArticle.mockRejectedValue(new NetworkError());
    jest.useFakeTimers(); // the runner sets one to try again
    await online();
    jest.useRealTimers();
    expect(await lists()).toEqual({ c: ['b'] });
    expect(server.collections[0].articleIds).toEqual(['b', 'a']);
    expect(await pendingCount()).toBe(1);
  });

  it('drops a change to something that is gone, shows what the server has and carries on', async () => {
    library.page.mockResolvedValue(page(['a'], { collections: [col('gone', []), col('kept', [])] }));
    await syncLibrary('u');
    server = { articles: ['a'], collections: [col('kept', [])] };
    await addToCollection('gone', ['a']);
    await addToCollection('kept', ['a']);
    await online();
    expect(await lists()).toEqual({ kept: ['a'] });
    expect(await listFailed()).toEqual([]);
  });

  it('parks what a full account refuses, with everything that builds on it', async () => {
    const id = await make('Weekend');
    await upsertItems([item('a')]);
    server.articles = ['a'];
    await addToCollection(id, ['a']);
    api.create.mockRejectedValueOnce(new ApiError(409, 'You can keep up to 50 collections.'));
    await online();
    const failed = await listFailed();
    expect(failed.map((f) => [describeOp(f.op), f.itemTitle])).toEqual([
      ['Create collection “Weekend”', null],
      ['Add 1 article to collection', 'Weekend'],
    ]);
    expect(failed[0].lastError).toBe('You can keep up to 50 collections.');
    // Still here, and sent in order once there is room.
    expect(await lists()).toEqual({ Weekend: ['a'] });
    await retryFailed();
    await online();
    expect(calls).toEqual(['create Weekend', 'add a']);
    expect(server.collections[0].articleIds).toEqual(['a']);
  });

  it('keeps collections made against a server that has none yet', async () => {
    await make('Weekend');
    api.create.mockRejectedValue(new ApiError(404, 'Not found'));
    await online();
    expect(await lists()).toEqual({ Weekend: [] });
    expect((await listFailed())[0].lastError).toMatch(/does not have collections/);
  });

  it('an answer that arrives after signing out changes nothing', async () => {
    await make('Weekend');
    api.create.mockImplementationOnce(async () => {
      await clearAllData();
      return { collections: [col('Weekend', [])] };
    });
    await online();
    expect(await listCollections()).toEqual([]);
  });

  it('puts an article back where it was', async () => {
    library.page.mockResolvedValue(page(['a', 'b', 'c'], { collections: [col('c', ['a', 'b', 'c'])] }));
    await syncLibrary('u');
    const putBack = await removeFromCollection('c', 'b');
    expect(await lists()).toEqual({ c: ['a', 'c'] });
    await putBack();
    expect(await lists()).toEqual({ c: ['a', 'b', 'c'] });
  });
});

describe('bootstrap', () => {
  it('stores the server order, with unsent changes on top', async () => {
    library.page.mockResolvedValue(page(['a', 'b', 'z'], { collections: [col('c', ['a', 'b'], true)] }));
    await syncLibrary('u');
    await moveInCollection('c', 'b', [null]);
    const mine = await make('Mine');
    library.page.mockResolvedValue(page(['a', 'b', 'z'], { collections: [col('c', ['a', 'z', 'b'], true)] }));
    await syncLibrary('u');
    expect(await listCollections()).toEqual([
      col('c', ['b', 'a', 'z'], true),
      { id: mine, name: 'Mine', isUpNext: false, articleIds: [] },
    ]);
  });

  it('does not bring back an article deleted here', async () => {
    library.page.mockResolvedValue(page(['a', 'b'], { collections: [col('c', ['a', 'b'])] }));
    await syncLibrary('u');
    await removeItems(['a']);
    await syncLibrary('u');
    expect(await lists()).toEqual({ c: ['b'] });
  });

  it('ignores collections read before a change the server has since taken', async () => {
    server = { articles: ['a', 'b'], collections: [col('c', ['a', 'b'])] };
    library.page.mockResolvedValue(page(['a', 'b'], { collections: server.collections }));
    await syncLibrary('u');
    await moveInCollection('c', 'b', [null]);
    library.page.mockImplementation(async () => {
      const read = page(['a', 'b'], { collections: server.collections });
      await online();
      return read;
    });
    await syncLibrary('u');
    expect(await lists()).toEqual({ c: ['b', 'a'] });
  });

  it('keeps local collections when an older server sends none', async () => {
    library.page.mockResolvedValue(page(['a'], { collections: [col('c', ['a'])] }));
    await syncLibrary('u');
    library.page.mockResolvedValue(page(['a']));
    await syncLibrary('u');
    expect(await lists()).toEqual({ c: ['a'] });
  });

  it('keeps queued Up Next articles from later pages, and drops what no page has', async () => {
    await upsertItems([item('stale')]);
    library.page
      .mockResolvedValueOnce(page(['a'], { nextCursor: { savedAt: 1, id: 'a' }, queued: [item('old')], collections: [col('c', ['old', 'stale'], true)] }))
      .mockImplementationOnce(async () => {
        expect(await getItem('old')).not.toBeNull();
        return page(['b']);
      });
    await syncLibrary('u');
    expect(await getItem('old')).not.toBeNull();
    expect(await getItem('stale')).toBeNull();
    expect(await lists()).toEqual({ c: ['old'] });
  });

  it('keeps an article saved while the pages were loading', async () => {
    library.page.mockImplementationOnce(async () => {
      await upsertItems([item('justSaved')]);
      return page(['a']);
    });
    await syncLibrary('u');
    expect(await getItem('justSaved')).not.toBeNull();
  });

  it('still fetches the text of a link saved offline after it has been sent', async () => {
    library.items.upsert.mockImplementation(async (i) => i);
    await upsertItems([{ ...item('stub'), pending: true }]);
    await enqueue({ kind: 'item.upsert', itemId: 'stub' });
    await online();
    expect((await getItem('stub'))?.pending).toBe(true);
  });
});
