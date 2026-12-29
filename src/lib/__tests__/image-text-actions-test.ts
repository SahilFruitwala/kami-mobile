/** @jest-environment node */
/** Reading images, against the real local db and a mocked server. */
import { http as rest, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

import { NetworkError } from '@/lib/api/client';
import type { LibraryItem } from '@/lib/api/types';
import { clearAllData } from '@/lib/db';
import { getItem, upsertItems } from '@/lib/db/items';
import { nextPending } from '@/lib/db/outbox';
import { ImageTextUnsupported, imageTextError, imageTextMessage, readImageText } from '@/lib/image-text-actions';
import { TEXT_FIRST_OPENING } from '@/lib/image-text';
import { addTag, retryPendingSaves, saveLink } from '@/lib/library-actions';
import { flushOutbox } from '@/lib/sync/outbox-runner';

jest.mock('expo-sqlite', () => jest.requireActual('@/lib/testing/fake-sqlite'));
jest.mock('expo/fetch', () => ({ fetch: (...args: Parameters<typeof fetch>) => globalThis.fetch(...args) }));
jest.mock('@/lib/reader-images', () => ({ prefetchArticleImages: jest.fn(), clearImageCache: jest.fn() }));
jest.mock('@/lib/prefs', () => ({ usePrefs: { getState: () => ({ prefs: { offlineImages: false } }) } }));
let mockIds = 0;
jest.mock('expo-crypto', () => ({ randomUUID: () => `made-${++mockIds}` }));
let mockOnline = true;
jest.mock('expo-network', () => ({ getNetworkStateAsync: async () => ({ isConnected: mockOnline }) }));

const API = 'https://kami.test/api';
const URL_ = 'https://e.test/post';
const PLAIN = '<figure><img src="https://e.test/1.png"></figure>';
const READ = `${PLAIN}${TEXT_FIRST_OPENING}<p>Words</p></blockquote>`;
const article = (over: Partial<LibraryItem> = {}): LibraryItem => ({
  id: 'a', url: URL_, canonicalUrl: URL_, title: 'Post', author: '', siteName: 'e.test', source: 'blog', wordCount: 0, readingMinutes: 1,
  excerpt: '', contentHtml: PLAIN, heroImage: null, published: null, savedAt: 1, archived: false, tags: [], folderId: null, highlights: [],
  favorited: false, note: '', ...over,
});

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(async () => {
  mockOnline = true;
  await clearAllData();
});
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const reads = (status: string, item = article({ contentHtml: READ, wordCount: 4 })) =>
  rest.post(`${API}/library/image-text/:id`, () => HttpResponse.json({ item, status }));

describe('readImageText', () => {
  it('takes the new text and keeps edits that have not been sent', async () => {
    await upsertItems([article()]);
    mockOnline = false;
    await addTag('a', 'mine');
    await flushOutbox();
    server.use(reads('added'));
    await expect(readImageText('a')).resolves.toBe('added');
    expect(await getItem('a')).toMatchObject({ contentHtml: READ, wordCount: 4, tags: ['mine'] });
    expect((await nextPending())?.op).toMatchObject({ kind: 'item.patch', itemId: 'a' });
  });

  it('tells an older server from an article that is gone', async () => {
    await upsertItems([article()]);
    const missing = rest.post(`${API}/library/image-text/:id`, () => HttpResponse.json({ error: 'Not found' }, { status: 404 }));
    server.use(missing, rest.get(`${API}/library/items/a`, () => HttpResponse.json(article())));
    await expect(readImageText('a')).rejects.toBeInstanceOf(ImageTextUnsupported);
    server.use(rest.get(`${API}/library/items/a`, () => HttpResponse.json({ error: 'Not found' }, { status: 404 })));
    await expect(readImageText('a')).rejects.toMatchObject({ status: 404 });
  });

  it('keeps the text here when the server has none yet', async () => {
    await upsertItems([article()]);
    server.use(reads('already', article({ contentHtml: '' })));
    await expect(readImageText('a')).rejects.toThrow();
    expect((await getItem('a'))?.contentHtml).toBe(PLAIN);
  });

  it("uses the web's words", () => {
    expect((['added', 'already', 'none', 'partial'] as const).map(imageTextMessage)).toEqual([
      'Added the text from the images',
      'Added the text from the images',
      'No readable text found in these images',
      'More images to go. Press the button again.',
    ]);
    expect(imageTextError(new Error('x'))).toBe("Couldn't read the images. Try again.");
    expect(imageTextError(new NetworkError())).toMatch(/Can't reach KAMI/);
  });
});

describe('saving a link', () => {
  it('lets the server fetch and store it, asking for image text only when ticked', async () => {
    const bodies: unknown[] = [];
    server.use(
      rest.post(`${API}/library/save`, async ({ request }) => {
        bodies.push(await request.json());
        return HttpResponse.json({ ok: true, item: article({ contentHtml: READ }), existed: false });
      }),
    );
    await expect(saveLink(URL_, { readImages: true })).resolves.toEqual({ ok: true, id: 'a', existing: false, pending: false });
    expect(await getItem('a')).toMatchObject({ contentHtml: READ, pending: false });
    expect(await nextPending()).toBeNull();
    await clearAllData();
    await saveLink(URL_);
    expect(bodies).toEqual([{ url: URL_, readImages: true }, { url: URL_ }]);
  });

  it('keeps unsent edits when the link turns out to be an article already here', async () => {
    await upsertItems([article()]);
    mockOnline = false;
    await addTag('a', 'mine');
    server.use(rest.post(`${API}/library/save`, () => HttpResponse.json({ ok: true, item: article({ contentHtml: READ }), existed: true })));
    await expect(saveLink('https://short.test/x')).resolves.toMatchObject({ id: 'a', existing: true });
    expect(await getItem('a')).toMatchObject({ contentHtml: READ, tags: ['mine'] });
  });

  it('remembers the tick for a link saved offline, and reads its images once the text is there', async () => {
    mockOnline = false;
    server.use(rest.post(`${API}/*`, () => HttpResponse.error()));
    const saved = await saveLink(URL_, { readImages: true });
    expect(saved).toMatchObject({ ok: true, pending: true });
    await new Promise((r) => setTimeout(r, 5)); // its own attempt to send ends, still offline

    mockOnline = true;
    const calls: string[] = [];
    server.resetHandlers();
    server.use(
      rest.post(`${API}/library/save`, async ({ request }) => {
        calls.push(((await request.json()) as { linkOnly?: boolean }).linkOnly ? 'save:link' : 'save');
        return HttpResponse.json({ ok: true, existed: false, item: article({ id: 'srv', contentHtml: '<p>Saved as a link.</p>' }) });
      }),
      rest.get(`${API}/library/items/:id`, () => HttpResponse.json(article({ id: 'srv', contentHtml: '<p>Saved as a link.</p>' }))),
      rest.post(`${API}/articles/extract`, () => HttpResponse.json({ ok: true, article: article() })),
      rest.post(`${API}/library/items`, async ({ request }) => {
        const sent = (await request.json()) as LibraryItem;
        calls.push(`upsert:${sent.contentHtml === PLAIN ? 'text' : 'stub'}`);
        return HttpResponse.json({ ...sent, id: 'srv' });
      }),
      rest.post(`${API}/library/image-text/:id`, ({ params }) => {
        calls.push(`read:${String(params.id)}`);
        return HttpResponse.json({ item: article({ id: 'srv', contentHtml: READ }), status: 'added' });
      }),
    );
    await flushOutbox();
    await retryPendingSaves();
    expect(calls).toEqual(['save:link', 'upsert:text', 'read:srv']);
    expect((await getItem('srv'))?.contentHtml).toBe(READ);
    await retryPendingSaves();
    expect(calls).toHaveLength(3);
  });

  it('still saves with a server that has no such route', async () => {
    server.use(
      rest.post(`${API}/library/save`, () => HttpResponse.json({ error: 'Not found' }, { status: 404 })),
      rest.post(`${API}/articles/extract`, () => HttpResponse.json({ ok: true, article: article() })),
      rest.post(`${API}/library/items`, async ({ request }) => HttpResponse.json(await request.json())),
    );
    await expect(saveLink(URL_)).resolves.toMatchObject({ ok: true, pending: false });
    await flushOutbox();
  });
});
