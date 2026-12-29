/** Article and folder writes from the actions, through the local db and the outbox, to a stand-in server with the real one's rules. */
import { articlesApi } from '@/lib/api/articles';
import { ApiError, NetworkError } from '@/lib/api/client';
import { libraryApi, type LibraryItemPatch } from '@/lib/api/library';
import type { Article, Folder, LibraryItem, LibraryPage } from '@/lib/api/types';
import { clearAllData, getDb, getMeta, migrate } from '@/lib/db';
import { getItem, listFolders, listItems, upsertItems } from '@/lib/db/items';
import { enqueue, listFailed, pendingCount, recordFailure, nextPending, retryFailed } from '@/lib/db/outbox';
import { applyHighlightOps, applyTagOps } from '@/lib/item-ops';
import {
  addFolder,
  addHighlight,
  addTag,
  fetchBody,
  keepLinksOffline,
  removeItems,
  removeTag,
  renameFolder,
  saveLink,
  setArchived,
  setFolder,
  setNote,
} from '@/lib/library-actions';
import { mergeDuplicates } from '@/lib/library-merge';
import { resetLocalData, syncLibrary } from '@/lib/sync/bootstrap';
import { downloadMissingText } from '@/lib/sync/offline-text';
import { flushOutbox } from '@/lib/sync/outbox-runner';

jest.mock('expo-sqlite', () => jest.requireActual('@/lib/testing/fake-sqlite'));
jest.mock('@/lib/api/library', () => ({
  libraryApi: {
    page: jest.fn(),
    saveUrl: jest.fn(),
    items: { get: jest.fn(), upsert: jest.fn(), patch: jest.fn(), remove: jest.fn() },
    folders: { add: jest.fn(), rename: jest.fn(), remove: jest.fn() },
  },
}));
jest.mock('@/lib/api/articles', () => ({ articlesApi: { extract: jest.fn() } }));
jest.mock('@/lib/reader-images', () => ({ prefetchArticleImages: jest.fn(), clearImageCache: jest.fn() }));
jest.mock('@/lib/prefs', () => ({ usePrefs: { getState: () => ({ prefs: { offlineImages: false } }) } }));
let mockIds = 0;
jest.mock('expo-crypto', () => ({ randomUUID: () => `made-${++mockIds}` }));
let mockOnline = false;
jest.mock('expo-network', () => ({ getNetworkStateAsync: async () => ({ isConnected: mockOnline }) }));

const api = jest.mocked(libraryApi);
const extract = jest.mocked(articlesApi.extract);

const at = (id: string) => `https://e.test/${id}`;
const item = (id: string, extra: Partial<LibraryItem> = {}): LibraryItem => ({
  id, url: at(id), canonicalUrl: at(id), title: id, author: '', siteName: 'e.test', source: 'blog',
  wordCount: 3, readingMinutes: 1, excerpt: '', contentHtml: `<p>${id}</p>`, heroImage: null, published: null, savedAt: 1000,
  archived: false, tags: [], folderId: null, highlights: [], favorited: false, note: '', ...extra,
});
const mark = (id: string, text = id) => ({ id, text, note: '', createdAt: 1, color: 'sumi' as const });
const article = (id: string, extra: Partial<Article> = {}): Article => ({
  url: at(id), canonicalUrl: at(id), title: `Read ${id}`, author: 'Ann', siteName: 'E', published: null, excerpt: 'Real', contentHtml: `<p>text of ${id}</p>`,
  wordCount: 9, readingMinutes: 2, source: 'blog', heroImage: null, ...extra,
});

/** The server's articles and folders, and what was asked of it. */
let server: Map<string, LibraryItem>;
let folders: Folder[];
let calls: string[];
/** Runs while the server is working on a request, before it answers. */
let during: ((call: string) => Promise<void>) | null;
const seen = async (call: string) => {
  calls.push(call);
  const run = during;
  during = null;
  await run?.(call);
};
const only = () => [...server.values()][0];
const refuse = (bad: boolean) => {
  if (bad) throw new ApiError(400, 'Too big');
};
const patches = () => api.items.patch.mock.calls.map((c) => c[1]);

const applyPatch = (row: LibraryItem, p: LibraryItemPatch): LibraryItem => ({
  ...row,
  ...(p.archived !== undefined ? { archived: p.archived } : {}),
  ...(p.favorited !== undefined ? { favorited: p.favorited } : {}),
  ...(p.note !== undefined ? { note: p.note } : {}),
  ...(p.folderId !== undefined ? { folderId: folders.some((f) => f.id === p.folderId) ? p.folderId : null } : {}),
  tags: applyTagOps(p.tags ?? row.tags, p.tagOps ?? []),
  highlights: applyHighlightOps(p.highlights ?? row.highlights, p.highlightOps ?? []),
});

/** What the fire-and-forget flush of an action started. */
const idle = () => new Promise((r) => setTimeout(r, 10));
const online = async () => {
  await idle();
  mockOnline = true;
  await flushOutbox();
};
const page = (extra: Partial<LibraryPage> = {}): LibraryPage => ({
  library: [...server.values()].map((i) => ({ ...i, contentHtml: '' })), folders: [...folders], nextCursor: null, total: server.size, ...extra,
});

beforeEach(async () => {
  jest.resetAllMocks();
  mockOnline = false;
  await idle();
  await clearAllData();
  server = new Map();
  folders = [];
  calls = [];
  during = null;
  api.page.mockImplementation(async () => page());
  api.saveUrl.mockImplementation(async (url, opts) => {
    await seen(`save ${url.replace(at(''), '')}`);
    const known = [...server.values()].find((i) => i.url === url || i.canonicalUrl === url);
    if (known) return { ok: true, item: known, existed: true };
    const made = opts?.linkOnly
      ? item(url, { url, canonicalUrl: url, title: 'e.test', excerpt: 'Saved as a link. Paste the article', contentHtml: '<p><em>Saved as a link.</em></p>' })
      : item(url, { url, canonicalUrl: url });
    server.set(made.id, made);
    return { ok: true, item: made, existed: false };
  });
  api.items.get.mockImplementation(async (id) => server.get(id) ?? null);
  api.items.upsert.mockImplementation(async (i) => {
    refuse(i.highlights.some((h) => h.text.length > 800));
    const known = [...server.values()].find((s) => s.id === i.id || s.url === i.url || s.canonicalUrl === i.canonicalUrl);
    const next = { ...i, id: known?.id ?? i.id, savedAt: known?.savedAt ?? i.savedAt, contentHtml: i.contentHtml || known?.contentHtml || '' };
    server.set(next.id, next);
    await seen(`upsert ${i.title}`);
    return next;
  });
  api.items.patch.mockImplementation(async (id, p) => {
    refuse((p.tagOps?.length ?? 0) > 50 || (p.highlightOps?.length ?? 0) > 50);
    refuse(!!p.highlightOps?.some((o) => o.op === 'add' && o.highlight.text.length > 800));
    const row = server.get(id);
    if (row) server.set(id, applyPatch(row, p));
    await seen(`patch ${id}`);
    return row ? server.get(id)! : null;
  });
  api.items.remove.mockImplementation(async (id) => {
    server.delete(id);
    await seen(`delete ${id}`);
  });
  api.folders.add.mockImplementation(async (f) => {
    refuse(f.name.length > 32);
    const known = folders.find((x) => x.name.toLowerCase() === f.name.toLowerCase());
    if (!known) folders.push({ id: f.id!, name: f.name });
    await seen(`folder ${f.name}`);
    return known ?? { id: f.id!, name: f.name };
  });
  extract.mockImplementation(async (url) => ({ ok: true, article: article(url.replace(at(''), '')) }));
});

afterEach(() => jest.restoreAllMocks());

/** Articles that are on the server and on this device. */
async function have(...items: LibraryItem[]) {
  for (const i of items) server.set(i.id, i);
  await upsertItems(items);
}

describe('1. edits made while a write is being sent', () => {
  it('sends an edit made while an earlier edit is in flight', async () => {
    await have(item('a'));
    await addTag('a', 'one');
    during = () => addTag('a', 'two');
    await online();
    expect(only().tags).toEqual(['one', 'two']);
    expect((await getItem('a'))?.tags).toEqual(['one', 'two']);
    expect(await pendingCount()).toBe(0);
  });

  it('keeps and sends an edit made while the article itself is in flight, under its new id', async () => {
    await keepLinksOffline([at('new')], { folderId: null, tags: [] });
    const { id } = (await listItems({ view: 'inbox' }))[0];
    during = async () => {
      await addTag(id, 'late');
      await setArchived([id], true);
    };
    await online();
    expect(only()).toMatchObject({ tags: ['late'], archived: true });
    expect(await getItem(only().id)).toMatchObject({ tags: ['late'], archived: true });
    expect(await getItem(id)).toBeNull();
  });

  it('undoes on the server what is undone here during the save', async () => {
    // A server without the save route takes the whole article.
    api.saveUrl.mockRejectedValue(new ApiError(404, 'Not found'));
    await keepLinksOffline([at('new')], { folderId: null, tags: ['x'] });
    const { id } = (await listItems({ view: 'inbox' }))[0];
    await setArchived([id], true);
    during = async () => {
      await setArchived([id], false);
      await removeTag(id, 'x');
    };
    await online();
    expect(only()).toMatchObject({ archived: false, tags: [] });
    expect(await getItem(only().id)).toMatchObject({ archived: false, tags: [] });
  });

  it('deletes an article that was deleted while it was being saved', async () => {
    await keepLinksOffline([at('new')], { folderId: null, tags: [] });
    const { id } = (await listItems({ view: 'inbox' }))[0];
    during = () => removeItems([id]);
    await online();
    expect(server.size).toBe(0);
    expect(await listItems({ view: 'inbox' })).toEqual([]);
    expect(await pendingCount()).toBe(0);
  });

  it('leaves an article the account already had when its offline copy is deleted during the save', async () => {
    server.set('srv', item('srv', { url: at('new'), canonicalUrl: at('new'), note: 'mine' }));
    await keepLinksOffline([at('new')], { folderId: null, tags: [] });
    const { id } = (await listItems({ view: 'inbox' }))[0];
    during = () => removeItems([id]);
    await online();
    expect(only().note).toBe('mine');
    expect(await pendingCount()).toBe(0);
  });

  it('deletes a link whose save may have arrived, though its answer never did', async () => {
    await keepLinksOffline([at('new')], { folderId: null, tags: [] });
    const { id } = (await listItems({ view: 'inbox' }))[0];
    during = async () => {
      server.set('srv', item('srv', { url: at('new'), canonicalUrl: at('new'), contentHtml: '<p>Saved as a link.</p>' }));
      throw new NetworkError();
    };
    await idle();
    mockOnline = true;
    jest.useFakeTimers(); // the runner sets one to try again
    await flushOutbox();
    jest.useRealTimers();
    expect(await pendingCount()).toBe(1);
    await removeItems([id]);
    await idle();
    await flushOutbox();
    expect(server.size).toBe(0);
  });

  it('changes nothing when the answer comes after signing out', async () => {
    await keepLinksOffline([at('new')], { folderId: null, tags: ['t'] });
    during = () => clearAllData();
    await online();
    expect(await listItems({ view: 'inbox' })).toEqual([]);
    expect(await pendingCount()).toBe(0);
  });
});

describe('2. links saved offline', () => {
  const before = () => item('srv', { url: at('new'), canonicalUrl: at('new'), title: 'Good title', tags: ['old'], note: 'mine', highlights: [mark('h')], folderId: 'f', archived: true });

  it('leaves an article the account already has as it is', async () => {
    folders = [{ id: 'f', name: 'F' }, { id: 'g', name: 'G' }];
    server.set('srv', before());
    await keepLinksOffline([at('new')], { folderId: 'g', tags: ['bulk'] });
    await online();
    expect(only()).toEqual(before());
    expect(await getItem('srv')).toMatchObject({ title: 'Good title', note: 'mine', tags: ['old'], folderId: 'f', archived: true, pending: false });
  });

  it('adds what was done to the link since', async () => {
    server.set('srv', before());
    await saveLinkOffline('new');
    const { id } = (await listItems({ view: 'inbox' }))[0];
    await addTag(id, 'mine');
    await addHighlight(id, 'A quote', 'sumi');
    await online();
    expect(only()).toMatchObject({ title: 'Good title', note: 'mine', tags: ['old', 'mine'], archived: true });
    expect(only().highlights.map((h) => h.text).sort()).toEqual(['A quote', 'h']);
    expect(await getItem('srv')).toMatchObject({ tags: ['old', 'mine'], note: 'mine' });
  });

  it('files and tags new links from an offline bulk save, in the order they were pasted', async () => {
    folders = [{ id: 'g', name: 'G' }];
    await keepLinksOffline([at('1'), at('2')], { folderId: 'g', tags: ['bulk'] });
    await online();
    expect([...server.values()].map((i) => [i.folderId, i.tags])).toEqual([['g', ['bulk']], ['g', ['bulk']]]);
    // The server dates each on arrival: the first link has to come last to be the newest.
    expect(calls.filter((c) => c.startsWith('save'))).toEqual(['save 2', 'save 1']);
  });

  it('still files them when the first answer got lost', async () => {
    folders = [{ id: 'g', name: 'G' }];
    await keepLinksOffline([at('new')], { folderId: 'g', tags: ['bulk'] });
    server.set('srv', item('srv', { url: at('new'), canonicalUrl: at('new'), contentHtml: '<p>Saved as a link.</p>' }));
    await online();
    expect(only()).toMatchObject({ folderId: 'g', tags: ['bulk'] });
  });

  it('fetches the text afterwards and uploads only that', async () => {
    await saveLinkOffline('new');
    await online();
    const { id } = only();
    expect(await getItem(id)).toMatchObject({ pending: true, contentHtml: '' });
    // Changed on the web meanwhile.
    server.set(id, { ...only(), tags: ['web'], note: 'web' });
    expect(await fetchBody(id)).toBeNull();
    expect(only()).toMatchObject({ contentHtml: '<p>text of new</p>', title: 'Read new', tags: ['web'], note: 'web' });
    expect(await getItem(id)).toMatchObject({ contentHtml: '<p>text of new</p>', title: 'Read new', pending: false });
    expect(await pendingCount()).toBe(0);
  });

  it('uploads text this device already has', async () => {
    api.saveUrl.mockResolvedValueOnce({ ok: false, error: 'Blocked' });
    mockOnline = true;
    const saved = await saveLink(at('new'));
    expect(saved).toMatchObject({ ok: true, pending: false });
    await idle();
    await flushOutbox();
    expect(only()).toMatchObject({ title: 'Read new', contentHtml: '<p>text of new</p>' });
    expect(await getItem(only().id)).toMatchObject({ title: 'Read new', contentHtml: '<p>text of new</p>' });
  });

  it('sends a stub queued by an earlier version, and works with a server that has no save route', async () => {
    api.saveUrl.mockRejectedValue(new ApiError(404, 'Not found'));
    await upsertItems([{ ...item('stub', { contentHtml: '', tags: ['t'] }), pending: true }]);
    await enqueue({ kind: 'item.upsert', itemId: 'stub' });
    await online();
    expect(only()).toMatchObject({ id: 'stub', tags: ['t'] });
    expect(await getItem('stub')).toMatchObject({ pending: true, tags: ['t'] });
    expect(await listFailed()).toEqual([]);
  });

  async function saveLinkOffline(id: string) {
    api.saveUrl.mockRejectedValueOnce(new NetworkError());
    extract.mockRejectedValueOnce(new NetworkError());
    await saveLink(at(id));
    await idle();
  }
});

describe('3. fetching the text of an article', () => {
  const edits = async () => {
    await setNote('a', 'new');
    await addTag('a', 't');
    await setArchived(['a'], true);
    await idle();
  };

  it('keeps edits made while the stored text loads', async () => {
    await have(item('a', { contentHtml: '' }));
    api.items.get.mockImplementationOnce(async () => {
      await edits();
      return item('a');
    });
    expect(await fetchBody('a')).toBeNull();
    expect(await getItem('a')).toMatchObject({ note: 'new', tags: ['t'], archived: true, contentHtml: '<p>a</p>' });
  });

  it('keeps edits made while the page is read, here and on the server', async () => {
    await have(item('a', { contentHtml: '' }));
    extract.mockImplementationOnce(async () => {
      await edits();
      mockOnline = true;
      return { ok: true, article: article('a') };
    });
    expect(await fetchBody('a')).toBeNull();
    await flushOutbox();
    for (const row of [only(), await getItem('a')]) {
      expect(row).toMatchObject({ note: 'new', tags: ['t'], archived: true, contentHtml: '<p>text of a</p>' });
    }
  });

  it('does not bring back an article deleted meanwhile', async () => {
    await have(item('a', { contentHtml: '' }));
    extract.mockImplementationOnce(async () => {
      await removeItems(['a']);
      return { ok: true, article: article('a') };
    });
    await fetchBody('a');
    expect(await getItem('a')).toBeNull();
    await online();
    expect(server.size).toBe(0);
  });
});

describe('4. long highlights', () => {
  it('cuts the quote to what the server takes, between words', async () => {
    await have(item('a'));
    const h = await addHighlight('a', 'word 😀😀 '.repeat(200), 'sumi');
    expect(h!.text.length).toBeLessThanOrEqual(800);
    expect(h!.text).toMatch(/(word|😀😀)$/u);
    await online();
    expect(only().highlights[0].text).toBe(h!.text);
    expect(await listFailed()).toEqual([]);
  });

  it('never cuts an emoji in half when there is no space to cut at', async () => {
    await have(item('a'));
    const h = await addHighlight('a', `x${'😀'.repeat(500)}`, 'sumi');
    expect(h!.text).toBe(`x${'😀'.repeat(399)}`);
  });
});

/** Take the database back to the version before, with these rows in the outbox, and open it again. */
async function upgradeWith(rows: { kind: string; itemId: string | null; payload: object; failed?: boolean; error?: string }[]) {
  const db = await getDb();
  const now = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  if (now?.user_version === 5) {
    await db.execAsync(`
      ALTER TABLE items ADD COLUMN content_html TEXT NOT NULL DEFAULT '';
      UPDATE items SET content_html = coalesce((SELECT html FROM item_bodies WHERE item_id = items.id), '');
      DROP TRIGGER items_deleted;
      DROP TRIGGER items_renamed;
      DROP TABLE item_bodies;
      ALTER TABLE outbox DROP COLUMN tried;
      PRAGMA user_version = 3;
    `);
  }
  for (const r of rows) {
    await db.runAsync(
      'INSERT INTO outbox (kind, item_id, payload_json, attempts, failed, last_error, created_at) VALUES (?, ?, ?, ?, ?, ?, 1)',
      r.kind, r.itemId, JSON.stringify({ kind: r.kind, ...r.payload }), r.failed ? 5 : 0, r.failed ? 1 : 0, r.error ?? null,
    );
  }
  await migrate(db);
}

describe('writes parked by earlier versions', () => {
  it('4. sends highlights that were too long', async () => {
    const long = mark('h', 'word '.repeat(300).trim());
    await have(item('a', { highlights: [long] }));
    server.set('a', item('a'));
    await upgradeWith([{ kind: 'item.patch', itemId: 'a', payload: { itemId: 'a', patch: { highlightOps: [{ op: 'add', highlight: long }] } }, failed: true, error: 'Too big' }]);
    await online();
    expect(only().highlights[0].text).toHaveLength(799);
    expect(await listFailed()).toEqual([]);
  });

  it('5. sends more tag changes than one request takes, in order', async () => {
    await have(item('a'));
    const tagOps = Array.from({ length: 120 }, (_, i) => ({ op: i % 2 ? 'remove' : 'add', tag: `t${Math.floor(i / 2)}` }));
    await upgradeWith([{ kind: 'item.patch', itemId: 'a', payload: { itemId: 'a', patch: { note: 'n', tagOps: [...tagOps, { op: 'add', tag: 'last' }] } }, failed: true }]);
    await online();
    expect(patches().map((p) => p.tagOps?.length)).toEqual([50, 50, 21]);
    expect(only()).toMatchObject({ note: 'n', tags: ['last'] });
    expect(await listFailed()).toEqual([]);
  });

  it('6. sends folders with a name that was too long', async () => {
    await upgradeWith([{ kind: 'folder.add', itemId: null, payload: { id: 'f', name: 'n'.repeat(60) }, failed: true }]);
    await online();
    expect(folders).toEqual([{ id: 'f', name: 'n'.repeat(32) }]);
  });
});

describe('5. more changes than one request takes', () => {
  it('starts a new write at the limit', async () => {
    await have(item('a'));
    for (let i = 0; i < 60; i++) await (i % 2 ? removeTag('a', 't') : addTag('a', 't'));
    await addTag('a', 'end');
    expect(await pendingCount()).toBe(2);
    await online();
    expect(only().tags).toEqual(['end']);
    expect(await listFailed()).toEqual([]);
  });
});

describe('6. folders', () => {
  it("uses the web's limits", async () => {
    const made = await addFolder(` ${'n'.repeat(60)} `);
    expect(made.ok).toBe(true);
    expect((await listFolders())[0].name).toBe('n'.repeat(32));
    if (made.ok) await renameFolder(made.id, 'm'.repeat(60));
    expect((await listFolders())[0].name).toBe('m'.repeat(32));
    // The same name is the same folder, as on the web.
    expect(await addFolder('M'.repeat(40))).toEqual(made);
    for (let i = 1; i < 24; i++) await addFolder(`Folder ${i}`);
    expect(await addFolder('One more')).toEqual({ ok: false, error: 'You can keep up to 24 folders.' });
    expect(await listFolders()).toHaveLength(24);
  });

  it('keeps articles filed when the server already has the folder under another id', async () => {
    folders = [{ id: 'srv', name: 'Work' }];
    await have(item('a'));
    const made = await addFolder('work');
    if (!made.ok) throw new Error(made.error);
    await setFolder('a', made.id);
    await online();
    expect(only().folderId).toBe('srv');
    expect((await getItem('a'))?.folderId).toBe('srv');
    expect(await listFolders()).toEqual([{ id: 'srv', name: 'Work' }]);
  });
});

describe('7. a sync that overlaps with writes', () => {
  /** The server reads the page, then `run` happens, then the page arrives. */
  const pullDuring = async (run: () => Promise<void>) => {
    api.page.mockImplementationOnce(async () => {
      const read = page();
      await run();
      await online();
      return read;
    });
    await syncLibrary('u');
  };

  it('does not undo an edit that was sent after the page was read', async () => {
    await have(item('a'), item('b'));
    await pullDuring(() => setArchived(['a'], true));
    expect((await getItem('a'))?.archived).toBe(true);
  });

  it('does not bring back an article deleted after the page was read', async () => {
    await have(item('a'), item('b'));
    await pullDuring(() => removeItems(['a']));
    expect(await getItem('a')).toBeNull();
  });

  it('keeps folders made after the page was read, and those not sent yet', async () => {
    await pullDuring(async () => void (await addFolder('Sent')));
    expect((await listFolders()).map((f) => f.name)).toEqual(['Sent']);
    mockOnline = false;
    await addFolder('Waiting');
    await syncLibrary('u');
    expect((await listFolders()).map((f) => f.name)).toEqual(['Sent', 'Waiting']);
  });

  it('takes changes made elsewhere the next time', async () => {
    await have(item('a'));
    await pullDuring(() => setArchived(['a'], true));
    server.set('a', item('a', { note: 'web' }));
    await syncLibrary('u');
    expect(await getItem('a')).toMatchObject({ archived: false, note: 'web' });
  });
});

describe('8. archiving offline', () => {
  it('says how long ago it was done', async () => {
    await have(item('a'));
    const now = jest.spyOn(Date, 'now').mockReturnValue(1_000_000);
    await setArchived(['a'], true);
    await addTag('a', 'before');
    now.mockReturnValue(4_000_000);
    await setNote('a', 'later');
    await online();
    expect(patches()).toEqual([{ archived: true, tagOps: [{ op: 'add', tag: 'before' }], note: 'later', archivedAgoMs: 3_000_000 }]);
  });

  it('says so for a link saved and archived offline, and not when it goes back to the inbox', async () => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(1_000_000);
    await keepLinksOffline([at('new')], { folderId: null, tags: [] });
    await setArchived([(await listItems({ view: 'inbox' }))[0].id], true);
    now.mockReturnValue(3_000_000);
    await online();
    expect(patches()).toEqual([{ archived: true, archivedAgoMs: 2_000_000 }]);
    mockOnline = false;
    await setArchived([only().id], false);
    await online();
    expect(patches()[1]).toEqual({ archived: false });
  });
});

describe('9. merging duplicates', () => {
  it.each([[['t']], [[]]])('keeps the copy when the article it was merged into is gone (tags %j)', async (tags) => {
    const same = { url: at('same'), canonicalUrl: at('same'), title: 'Same' };
    await have(item('old', { ...same, savedAt: 1 }), item('new', { ...same, savedAt: 2, tags }));
    await mergeDuplicates(['old', 'new']);
    server.delete('old');
    await online();
    expect([...server.keys()]).toEqual(['new']);
    expect((await listFailed()).map((r) => [r.op.kind, r.lastError])).toEqual([['item.delete', expect.stringMatching(/no longer/)]]);
    // Trying again doesn't delete it either.
    await retryFailed();
    await flushOutbox();
    expect([...server.keys()]).toEqual(['new']);
  });

  it('follows the kept article to its new id', async () => {
    const same = { url: at('same'), canonicalUrl: at('same'), title: 'Same' };
    await upsertItems([item('stub', { ...same, savedAt: 1 })]);
    await enqueue({ kind: 'item.upsert', itemId: 'stub' });
    server.set('copy', item('copy', { url: at('other'), canonicalUrl: at('other') }));
    await enqueue({ kind: 'item.delete', itemId: 'copy', mergedInto: 'stub' });
    await online();
    expect([...server.keys()]).toEqual([at('same')]);
    expect(await listFailed()).toEqual([]);
  });

  it('waits when the kept article itself could not be saved', async () => {
    server.set('copy', item('copy'));
    await upsertItems([item('stub')]);
    await enqueue({ kind: 'item.upsert', itemId: 'stub' });
    await recordFailure((await nextPending())!.seq, 'Boom', 1);
    await enqueue({ kind: 'item.delete', itemId: 'copy', mergedInto: 'stub' });
    await online();
    expect(server.has('copy')).toBe(true);
  });
});

describe('10. two accounts, one after the other', () => {
  it("does not take another account's running sync for one's own", async () => {
    let answer: (p: LibraryPage) => void = () => undefined;
    api.page.mockImplementationOnce(() => new Promise((r) => (answer = r)));
    const first = syncLibrary('one');
    await idle();
    await resetLocalData();
    server.set('b', item('b'));
    await syncLibrary('two');
    answer(page({ library: [item('a')] }));
    await first;
    expect((await listItems({ view: 'inbox' })).map((i) => i.id)).toEqual(['b']);
    expect(await getMeta('userId')).toBe('two');
  });

  it('shares one sync between callers for the same account', async () => {
    await Promise.all([syncLibrary('u'), syncLibrary('u')]);
    expect(api.page).toHaveBeenCalledTimes(1);
    await resetLocalData();
    await syncLibrary('u');
    expect(api.page).toHaveBeenCalledTimes(2);
  });
});

describe('11. article text for offline reading', () => {
  /** Signed in, with the articles listed but no text here yet, as the server sends them. */
  async function listed(...items: LibraryItem[]) {
    for (const i of items) server.set(i.id, i);
    api.page.mockResolvedValue(page({ library: items.map((i) => ({ ...i, contentHtml: '' })) }));
    await syncLibrary('u');
  }
  const text = async (id: string) => (await getItem(id))?.contentHtml;
  const many = (n: number) => Array.from({ length: n }, (_, i) => item(`t${n}-${i}`));

  it('downloads the text of every article after a sync', async () => {
    const all = many(9);
    await listed(...all);
    await downloadMissingText('u');
    for (const i of all) expect(await text(i.id)).toBe(i.contentHtml);
    await downloadMissingText('u');
    expect(api.items.get).toHaveBeenCalledTimes(9);
  });

  it('leaves tags and notes made here alone, and does not ask for bare links', async () => {
    await listed(item('mine'), item('bare', { wordCount: 0, contentHtml: '' }));
    await addTag('mine', 'here');
    await downloadMissingText('u');
    expect(await getItem('mine')).toMatchObject({ contentHtml: '<p>mine</p>', tags: ['here'] });
    expect(api.items.get).not.toHaveBeenCalledWith('bare');
  });

  it('stops when offline and goes on after the next sync', async () => {
    const all = many(8);
    await listed(...all);
    api.items.get.mockRejectedValue(new NetworkError());
    await downloadMissingText('u');
    expect(api.items.get).toHaveBeenCalledTimes(4);
    api.items.get.mockImplementation(async (id) => server.get(id) ?? null);
    await downloadMissingText('u');
    for (const i of all) expect(await text(i.id)).toBe(i.contentHtml);
  });

  it('is not held up by one article the server fails on', async () => {
    const all = many(6);
    await listed(...all);
    api.items.get.mockImplementation(async (id) => {
      if (id === all[0].id) throw new ApiError(500, 'Boom');
      return server.get(id) ?? null;
    });
    await downloadMissingText('u');
    expect(await text(all[0].id)).toBe('');
    for (const i of all.slice(1)) expect(await text(i.id)).toBe(i.contentHtml);
  });

  it('stops when the reader signs out', async () => {
    await listed(...many(7));
    api.items.get.mockImplementationOnce(async (id) => {
      await resetLocalData();
      return server.get(id) ?? null;
    });
    await downloadMissingText('u');
    expect(api.items.get).toHaveBeenCalledTimes(4);
    expect(await listItems({ view: 'inbox' })).toEqual([]);
  });
});
