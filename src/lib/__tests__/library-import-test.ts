/** @jest-environment node */
import { http as rest, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

import { setTokenProvider } from '@/lib/api/client';
import type { LibraryItem } from '@/lib/api/types';
import { restoreCollections } from '@/lib/collection-hooks';
import { getDb } from '@/lib/db';
import * as items from '@/lib/db/items';
import { importLibraryFile, importLinks, importSnapshot, restorableItem } from '@/lib/library-import';
import { syncNow } from '@/lib/sync/bootstrap';

jest.mock('expo/fetch', () => ({ fetch: (...args: Parameters<typeof fetch>) => globalThis.fetch(...args) }));
jest.mock('@/lib/db', () => ({ getDb: jest.fn() }));
jest.mock('@/lib/db/items', () => ({ listFolders: jest.fn(), upsertFolderLocal: jest.fn(), upsertItems: jest.fn() }));
jest.mock('@/lib/sync/bootstrap', () => ({ syncNow: jest.fn(async () => undefined) }));
jest.mock('@/lib/collection-hooks', () => ({ restoreCollections: jest.fn(async () => undefined) }));

const API = 'https://kami.test/api/library';
const server = setupServer();
beforeAll(() => {
  setTokenProvider(async () => 't');
  server.listen({ onUnhandledRequest: 'error' });
});
afterAll(() => server.close());

let local: { id: string; url: string; canonical_url: string }[] = [];
beforeEach(() => {
  server.resetHandlers();
  jest.clearAllMocks();
  local = [];
  jest.mocked(getDb).mockResolvedValue({ getAllAsync: async () => local } as never);
  jest.mocked(items.listFolders).mockResolvedValue([]);
});

const article = (id: string, over: Partial<LibraryItem> = {}): LibraryItem => ({
  id, url: `https://a.test/${id}`, canonicalUrl: `https://a.test/${id}`, title: id, author: 'Ann', siteName: 'S', source: 'blog', wordCount: 5,
  readingMinutes: 1, excerpt: 'e', contentHtml: '<p>b</p>', heroImage: null, published: null, savedAt: 1000, archived: true, tags: ['t'],
  folderId: null, highlights: [{ id: 'h', text: 'x', note: 'n', createdAt: 5, color: 'sumi' }], favorited: true, note: 'note', ...over,
});

/** Accepts every article and records what was sent. */
function acceptItems() {
  const sent: LibraryItem[] = [];
  server.use(
    rest.post(`${API}/items`, async ({ request }) => {
      expect(new URL(request.url).search).toBe('');
      const body = (await request.json()) as LibraryItem;
      sent.push(body);
      return HttpResponse.json(body.id === 'taken' ? { ...body, id: 'minted' } : body);
    }),
  );
  return sent;
}

describe('library JSON import', () => {
  it('restores everything the file holds', async () => {
    const sent = acceptItems();
    const file = { ...article('a'), archivedAt: 2000 };
    await expect(importSnapshot({ library: [file], folders: [], collections: [] })).resolves.toMatchObject({ added: 1, skipped: 0, failed: 0, stopped: null });
    expect(sent).toEqual([file]);
    expect(items.upsertItems).toHaveBeenCalledWith([{ ...file, pending: false }]);
  });

  it('never sends an article that is already here, or one twice', async () => {
    const sent = acceptItems();
    local = [{ id: 'mine', url: 'https://a.test/a', canonical_url: 'https://a.test/canon' }];
    const totals = await importSnapshot({
      library: [article('a'), article('b', { canonicalUrl: 'https://a.test/canon' }), article('mine', { url: 'https://z.test', canonicalUrl: 'https://z.test' }), article('c'), article('c')],
      folders: [],
      collections: [],
    });
    expect(totals).toMatchObject({ added: 1, skipped: 4, failed: 0 });
    expect(sent.map((i) => i.id)).toEqual(['c']);
  });

  it('files articles in the same folder, one with its name, or a new one', async () => {
    const sent = acceptItems();
    jest.mocked(items.listFolders).mockResolvedValue([{ id: 'f1', name: 'Renamed' }, { id: 'work-here', name: 'work' }]);
    server.use(
      rest.post(`${API}/folders`, async ({ request }) => {
        const f = (await request.json()) as { id: string; name: string };
        return f.name === 'Full' ? HttpResponse.json({ error: 'Folder limit reached.' }, { status: 409 }) : HttpResponse.json({ ...f, id: 'made' });
      }),
    );
    const totals = await importSnapshot({
      library: ['f1', 'f2', 'f3', 'f4', 'unknown'].map((f) => article(f, { folderId: f })),
      folders: [{ id: 'f1', name: 'One' }, { id: 'f2', name: 'Work' }, { id: 'f3', name: 'New' }, { id: 'f4', name: 'Full' }],
      collections: [],
    });
    const folderOf = Object.fromEntries(sent.map((i) => [i.id, i.folderId]));
    expect(folderOf).toEqual({ f1: 'f1', f2: 'work-here', f3: 'made', f4: null, unknown: null });
    expect(totals.notes).toEqual(['1 folder could not be created, so those articles are unfiled.']);
  });

  it('hands collections over with the ids articles have here', async () => {
    acceptItems();
    local = [{ id: 'mine', url: 'https://a.test/a', canonical_url: 'https://a.test/a' }];
    await importSnapshot({
      library: [article('a'), article('taken'), article('bad', { url: 'ftp://x', canonicalUrl: '' })],
      folders: [],
      collections: [{ name: 'C', isUpNext: true, articleIds: ['taken', 'bad', 'a'] }],
    });
    expect(restoreCollections).toHaveBeenCalledWith([{ name: 'C', isUpNext: true, articleIds: ['minted', 'mine'] }]);
  });

  it('counts refused articles and carries on, but stops when signed out or rate limited', async () => {
    server.use(rest.post(`${API}/items`, async ({ request }) => {
      const { id } = (await request.json()) as LibraryItem;
      if (id === 'no') return HttpResponse.json({ error: 'Nope' }, { status: 400 });
      if (id === 'limit') return HttpResponse.json({ error: 'Slow down' }, { status: 429 });
      return HttpResponse.json(article(id));
    }));
    const library = ['no', 'a', 'b', 'c', 'limit', 'd', 'e', 'f', 'never sent'].map((id) => article(id));
    const totals = await importSnapshot({ library, folders: [], collections: [] });
    expect(totals).toMatchObject({ added: 6, failed: 1 });
    expect(totals.stopped).toMatch(/Too many requests/);
  });

  it('fills in what the server insists on', () => {
    const bare = restorableItem({ url: 'https://a.test/x#y', title: 'T', highlights: [{ text: '' }, { text: 'q', color: 'pink' }], readingMinutes: 0 } as never, null, 77);
    expect(bare).toMatchObject({
      id: 'https://a.test/x', canonicalUrl: 'https://a.test/x#y', readingMinutes: 1, savedAt: 77, tags: [], archived: false,
      highlights: [{ id: '77-1', text: 'q', note: '', createdAt: 77, color: 'vermilion' }],
    });
    expect(restorableItem(article('a', { url: 'javascript:alert(1)' }), null)).toBeNull();
  });
});

describe('OPML import', () => {
  it('sends links in chunks and adds up the answers', async () => {
    const sizes: number[] = [];
    server.use(rest.post(`${API}/import-links`, async ({ request }) => {
      const { links } = (await request.json()) as { links: unknown[] };
      sizes.push(links.length);
      return HttpResponse.json({ imported: links.length - 2, skipped: 1, errors: [{ url: 'x', error: 'bad' }], warnings: ['w'] });
    }));
    const links = Array.from({ length: 600 }, (_, i) => ({ url: `https://a.test/${i}`, title: 't' }));
    const totals = await importLinks([...links, { url: `https://a.test/${'x'.repeat(2000)}`, title: 'too long' }]);
    expect(sizes).toEqual([500, 100]);
    expect(totals).toEqual({ added: 596, skipped: 2, failed: 3, notes: ['w'], stopped: null });
  });

  it('explains an older server', async () => {
    server.use(rest.post(`${API}/import-links`, () => HttpResponse.json({ error: 'Not found' }, { status: 404 })));
    await expect(importLinks([{ url: 'https://a.test', title: 't' }])).rejects.toThrow('needs an update');
  });
});

describe('importLibraryFile', () => {
  it('syncs before looking for duplicates and again afterwards', async () => {
    acceptItems();
    jest.mocked(syncNow).mockImplementationOnce(async () => void (local = [{ id: 'a', url: 'https://a.test/a', canonical_url: 'https://a.test/a' }]));
    const file = `\uFEFF${JSON.stringify({ library: [article('a'), article('b')] })}`;
    await expect(importLibraryFile('kami.json', file, 'u')).resolves.toMatchObject({ added: 1, skipped: 1 });
    expect(syncNow).toHaveBeenCalledTimes(2);
  });

  it('refuses unreadable files before doing anything', async () => {
    await expect(importLibraryFile('x.json', '{oops', 'u')).rejects.toThrow('Could not read that file.');
    await expect(importLibraryFile('x.txt', '<opml><body/></opml>', 'u')).rejects.toThrow('No feeds found');
    expect(syncNow).not.toHaveBeenCalled();
  });

  it('imports nothing when the library cannot be synced first', async () => {
    jest.mocked(syncNow).mockRejectedValueOnce(new Error('offline'));
    await expect(importLibraryFile('k.json', JSON.stringify({ library: [article('a')] }), 'u')).rejects.toThrow('offline');
  });
});
