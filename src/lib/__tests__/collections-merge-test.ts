/** Merging duplicates and importing a library against the real local db, with collections and parked writes. */
import { ApiError } from '@/lib/api/client';
import { collectionsApi } from '@/lib/api/collections';
import { libraryApi } from '@/lib/api/library';
import type { LibraryItem } from '@/lib/api/types';
import { addToCollection, createCollection } from '@/lib/collection-actions';
import { restoreCollections } from '@/lib/collection-hooks';
import { clearAllData } from '@/lib/db';
import { listCollections } from '@/lib/db/collections';
import { upsertItems } from '@/lib/db/items';
import { discardFailed, listFailed, nextPending, recordFailure, removeOp } from '@/lib/db/outbox';
import { mergeDuplicates } from '@/lib/library-merge';
import { flushOutbox } from '@/lib/sync/outbox-runner';

jest.mock('expo-sqlite', () => jest.requireActual('@/lib/testing/fake-sqlite'));
jest.mock('@/lib/api/client', () => ({ ...jest.requireActual('@/lib/api/client'), API_URL: 'https://kami.test' }));
jest.mock('@/lib/api/library', () => ({ libraryApi: { items: { upsert: jest.fn(), patch: jest.fn(), remove: jest.fn() } } }));
jest.mock('@/lib/api/collections', () => ({ collectionsApi: { replaceArticle: jest.fn(), list: jest.fn() } }));
jest.mock('@/lib/reader-images', () => ({ prefetchArticleImages: jest.fn(), clearImageCache: jest.fn() }));
let mockIds = 0;
jest.mock('expo-crypto', () => ({ randomUUID: () => `made-${++mockIds}` }));
let mockOnline = false;
jest.mock('expo-network', () => ({ getNetworkStateAsync: async () => ({ isConnected: mockOnline }) }));

const item = (id: string, savedAt: number, tags: string[] = []): LibraryItem & { pending: boolean } => ({
  id, url: 'https://e.test/same', canonicalUrl: 'https://e.test/same', title: 'Same', author: '', siteName: '', source: 'blog',
  wordCount: 10, readingMinutes: 1, excerpt: '', contentHtml: '<p>x</p>', heroImage: null, published: null, savedAt,
  archived: false, tags, folderId: null, highlights: [], favorited: false, note: '', pending: false,
});
const idle = () => new Promise((r) => setTimeout(r, 5));

/** Forget queued writes, as if they had been sent. */
async function emptyQueue() {
  for (let row = await nextPending(); row; row = await nextPending()) await removeOp(row.seq);
  await discardFailed();
}

beforeEach(async () => {
  mockOnline = false;
  await idle();
  await clearAllData();
  await upsertItems([item('old', 1), item('new', 2, ['kept'])]);
});

it('gives the surviving article the place its copy had, before the copy is deleted', async () => {
  const made = await createCollection('Weekend');
  if (!made.ok) throw new Error(made.error);
  await addToCollection(made.id, ['new']);
  await idle();
  await emptyQueue();
  await mergeDuplicates(['old', 'new']);
  await idle();
  expect((await listCollections())[0].articleIds).toEqual(['old']);
  const kinds: string[] = [];
  for (let row = await nextPending(); row; row = await nextPending()) {
    kinds.push(row.op.kind);
    await removeOp(row.seq);
  }
  expect(kinds).toEqual(['item.patch', 'collectionReplace', 'item.delete']);
  expect(collectionsApi.replaceArticle).not.toHaveBeenCalled();
});

it('never deletes a copy whose tags could not be saved on the surviving article', async () => {
  jest.mocked(libraryApi.items.patch).mockRejectedValue(new ApiError(400, 'Rejected'));
  await mergeDuplicates(['old', 'new']);
  await idle();
  await recordFailure((await nextPending())!.seq, 'Rejected', 1);
  mockOnline = true;
  await flushOutbox();
  expect(libraryApi.items.remove).not.toHaveBeenCalled();
  expect((await listFailed()).map((r) => r.op.kind)).toEqual(['item.patch', 'item.delete']);
});

it('adds imported collections to the one with the same name and keeps an Up Next already chosen', async () => {
  const made = await createCollection('Weekend');
  if (!made.ok) throw new Error(made.error);
  await restoreCollections([
    { name: 'weekend', isUpNext: true, articleIds: ['old'] },
    { name: 'Work', isUpNext: true, articleIds: ['new', 'old'] },
  ]);
  expect((await listCollections()).map((c) => [c.name, c.isUpNext, c.articleIds])).toEqual([
    ['Weekend', true, ['old']],
    ['Work', false, ['new', 'old']],
  ]);
});
