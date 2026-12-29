/** The app-wide bulk save against the real local db and outbox. */
import { NetworkError } from '@/lib/api/client';
import { libraryApi, type BulkSaveBody } from '@/lib/api/library';
import type { BulkSaveLinksResult, LibraryItem } from '@/lib/api/types';
import type { BulkOutcome } from '@/lib/bulk-save';
import { clearBulkSave, dismissBulkResults, retryBulkSave, setBulkFolder, setBulkTags, startBulkSave, useBulkSaveStore } from '@/lib/bulk-save-store';
import { clearAllData, setMeta } from '@/lib/db';
import { getItem, listItems, upsertFolderLocal, upsertItems } from '@/lib/db/items';
import { enqueue, nextPending, removeOp, type OutboxOp } from '@/lib/db/outbox';
import { syncNow } from '@/lib/sync/bootstrap';

jest.mock('expo-sqlite', () => jest.requireActual('@/lib/testing/fake-sqlite'));
jest.mock('@/lib/api/library', () => ({ libraryApi: { bulkSave: jest.fn() } }));
jest.mock('@/lib/reader-images', () => ({ prefetchArticleImages: jest.fn(), clearImageCache: jest.fn() }));
// Queued writes stay queued, to look at.
jest.mock('@/lib/sync/outbox-runner', () => ({ flushOutbox: jest.fn(async () => undefined) }));
jest.mock('@/lib/sync/bootstrap', () => ({ syncNow: jest.fn(async () => undefined) }));
let mockIds = 0;
jest.mock('expo-crypto', () => ({ randomUUID: () => `made-${++mockIds}` }));
let mockOnline = true;
jest.mock('expo-network', () => ({ getNetworkStateAsync: async () => ({ isConnected: mockOnline }) }));

const send = jest.mocked(libraryApi.bulkSave);
const urls = (n: number) => Array.from({ length: n }, (_, i) => `https://example.com/${i}`);
const item = (url: string, extra: Partial<LibraryItem> = {}): LibraryItem => ({
  id: `srv-${url}`, url, canonicalUrl: url, title: url, author: '', siteName: '', source: 'blog', wordCount: 100, readingMinutes: 1,
  excerpt: '', contentHtml: '', heroImage: null, published: null, savedAt: 1, archived: false, tags: [], folderId: null, highlights: [],
  favorited: false, note: '', ...extra,
});
/** What today's server does: files and tags the new articles itself. */
const allSaved = async (b: BulkSaveBody): Promise<BulkSaveLinksResult> => ({
  saved: b.urls.map((u) => item(u, { folderId: b.folderId ?? null, tags: b.tags ?? [] })), skipped: [], errors: [], unread: [],
});
const statuses = (outcomes: BulkOutcome[] | null) => outcomes?.map((o) => o.status);
const library = () => listItems({ view: 'inbox' });
async function takeQueue(): Promise<OutboxOp[]> {
  const ops: OutboxOp[] = [];
  for (let row = await nextPending(); row; row = await nextPending()) {
    ops.push(row.op);
    await removeOp(row.seq);
  }
  return ops;
}

beforeEach(async () => {
  mockOnline = true;
  jest.clearAllMocks();
  send.mockImplementation(allSaved);
  clearBulkSave();
  await clearAllData();
});

it('sends once for a double tap', async () => {
  await Promise.all([startBulkSave(urls(2)), startBulkSave(urls(2))]);
  expect(send).toHaveBeenCalledTimes(1);
  expect(await library()).toHaveLength(2);
});

it('clears itself when everything went well, and keeps the list when not', async () => {
  setBulkTags('x');
  expect(statuses(await startBulkSave(urls(1)))).toEqual(['saved']);
  expect(useBulkSaveStore.getState()).toMatchObject({ tagText: '', outcomes: null, busy: false });

  await setMeta('userId', 'u1');
  send.mockImplementation(async (b) => ({ saved: [], skipped: b.urls, errors: [], unread: [] }));
  expect(statuses(await startBulkSave(['https://example.com/elsewhere']))).toEqual(['already']);
  expect(useBulkSaveStore.getState().outcomes).toHaveLength(1);
  expect(useBulkSaveStore.getState().busy).toBe(false);
  // In the library, but not on this device yet: fetch it.
  await new Promise((r) => setTimeout(r, 5));
  expect(syncNow).toHaveBeenCalledWith('u1');
});

it('keeps going when the screen is closed meanwhile', async () => {
  const saving = startBulkSave(urls(1));
  dismissBulkResults();
  expect(statuses(await saving)).toEqual(['saved']);
  expect(await library()).toHaveLength(1);
});

it('retries only the failed links', async () => {
  const [a, b] = urls(2);
  send.mockResolvedValueOnce({ saved: [item(a)], skipped: [], errors: [{ url: b, error: "KAMI couldn't store this one.", retry: true }], unread: [] });
  await startBulkSave([a, b]);
  expect(statuses(await retryBulkSave())).toEqual(['saved', 'saved']);
  expect(send.mock.lastCall?.[0].urls).toEqual([b]);
});

it('drops the answer of a save that belonged to someone else', async () => {
  let release = () => undefined as void;
  send.mockImplementation((b) => new Promise((resolve) => (release = () => void allSaved(b).then(resolve))));
  const saving = startBulkSave(urls(1));
  await new Promise((r) => setTimeout(r, 5));
  clearBulkSave(); // signed out
  release();
  expect(await saving).toBeNull();
  expect(await library()).toHaveLength(0);
  expect(useBulkSaveStore.getState().outcomes).toBeNull();
});

it('sends the folder and tags, and has nothing left to sync', async () => {
  setBulkFolder('f1');
  setBulkTags('green, Green, black');
  await startBulkSave(urls(1));
  expect(send).toHaveBeenCalledWith({ urls: urls(1), folderId: 'f1', tags: ['green', 'black'] });
  expect((await library())[0]).toMatchObject({ folderId: 'f1', tags: ['green', 'black'] });
  expect(await takeQueue()).toEqual([]);
});

it('files articles itself when an older server ignored the folder and tags', async () => {
  send.mockImplementation((b) => allSaved({ urls: b.urls }));
  setBulkFolder('f1');
  setBulkTags('green, black');
  await startBulkSave(urls(1));
  const [saved] = await library();
  expect(saved).toMatchObject({ folderId: 'f1', tags: ['green', 'black'] });
  const tagOps = [{ op: 'add', tag: 'green' }, { op: 'add', tag: 'black' }];
  expect(await takeQueue()).toEqual([{ kind: 'item.patch', itemId: saved.id, patch: { folderId: 'f1', tagOps } }]);
});

it("doesn't name a folder the server hasn't got yet, and files the articles after it", async () => {
  await upsertFolderLocal({ id: 'f1', name: 'Tea' });
  await enqueue({ kind: 'folder.add', id: 'f1', name: 'Tea' });
  setBulkFolder('f1');
  await startBulkSave(urls(1));
  expect(send).toHaveBeenCalledWith({ urls: urls(1) });
  expect((await library())[0].folderId).toBe('f1');
  expect((await takeQueue()).map((op) => op.kind)).toEqual(['folder.add', 'item.patch']);
});

it('offline: keeps links as articles to sync later, in order, with the folder and tags', async () => {
  mockOnline = false;
  setBulkFolder('f1');
  setBulkTags('tea');
  const list = ['https://youtu.be/abC', 'https://youtu.be/aBc', 'https://example.com/%E0%A4%A'];
  expect(statuses(await startBulkSave(list))).toEqual(['kept', 'kept', 'kept']);
  expect(send).not.toHaveBeenCalled();
  const saved = await library();
  expect(saved.map((i) => i.url)).toEqual(list);
  for (const i of saved) expect(i).toMatchObject({ folderId: 'f1', tags: ['tea'], pending: true });
  expect((await takeQueue()).map((op) => op.kind)).toEqual(['item.upsert', 'item.upsert', 'item.upsert']);

  // Back online, the same list is known here even before it has synced.
  mockOnline = true;
  clearBulkSave();
  expect(statuses(await startBulkSave(list))).toEqual(['already', 'already', 'already']);
  expect(send).not.toHaveBeenCalled();
});

it('leaves an article that is already here as it was', async () => {
  const [a, b] = urls(2);
  await upsertItems([item(a, { id: 'mine', tags: ['old'] })]);
  setBulkTags('new');
  expect(statuses(await startBulkSave([a, b]))).toEqual(['already', 'saved']);
  expect(send).toHaveBeenCalledWith({ urls: [b], tags: ['new'] });
  expect((await getItem('mine'))?.tags).toEqual(['old']);
});

it('stores nothing for a request whose answer was lost', async () => {
  send.mockRejectedValueOnce(new NetworkError());
  const outcomes = await startBulkSave(urls(2));
  expect(outcomes).toEqual(urls(2).map((url) => expect.objectContaining({ url, status: 'failed', retry: true })));
  expect(await library()).toHaveLength(0);
  expect(await takeQueue()).toEqual([]);
});
