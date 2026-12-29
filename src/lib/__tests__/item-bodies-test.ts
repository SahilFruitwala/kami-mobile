/** Article text is kept apart from the rows the lists read, and only real changes are announced. */
import type { LibraryItem } from '@/lib/api/types';
import { clearAllData, getDb, migrate, onDbChange, type DbTable } from '@/lib/db';
import { applyServerCopy, deleteItemsLocal, fillMissingText, getItem, idsMissingText, listFolders, listItems, saveText, storageStats, takeServerFolders, takeServerItems, upsertItems } from '@/lib/db/items';
import { takeServerCollections } from '@/lib/db/outbox';
import { textOf } from '@/lib/library-item';

jest.mock('expo-sqlite', () => jest.requireActual('@/lib/testing/fake-sqlite'));

const item = (id: string, over: Partial<LibraryItem> = {}): LibraryItem => ({
  id, url: `https://e.test/${id}`, canonicalUrl: `https://e.test/${id}`, title: `Title ${id}`, author: '', siteName: 'e.test', source: 'blog',
  wordCount: 5, readingMinutes: 1, excerpt: '', contentHtml: `<p>${id}</p>`, heroImage: null, published: null, savedAt: 1,
  archived: false, tags: ['One "quoted"', '日本 😀'], folderId: null, highlights: [{ id: 'h', text: 'x', note: '', createdAt: 1, color: 'sumi' }], favorited: false, note: 'it\'s\n"fine"', hasOriginal: false, ...over,
});
const lean = (i: LibraryItem): LibraryItem => ({ ...i, contentHtml: '' });
const always = () => true;
const bodies = async () => (await (await getDb()).getAllAsync<{ item_id: string }>('SELECT item_id FROM item_bodies ORDER BY item_id')).map((r) => r.item_id);

/** What `task` tells the screens to read again. */
async function announced(task: () => Promise<unknown>): Promise<DbTable[]> {
  const seen: DbTable[] = [];
  const offs = (['items', 'bodies', 'folders', 'collections'] as const).map((t) => onDbChange(() => seen.push(t), [t]));
  await task();
  offs.forEach((off) => off());
  return seen;
}

beforeEach(clearAllData);

it('gives back exactly what was stored', async () => {
  const a = item('a', { tidyState: 'pending', hasOriginal: true, heroImage: 'https://e.test/a.png', published: '2026-01-01' });
  await upsertItems([a]);
  expect(await getItem('a')).toEqual({ ...a, pending: false });
  const { contentHtml: _, ...row } = a;
  expect(await listItems({ view: 'inbox' })).toEqual([{ ...row, pending: false }]);
});

it('moves the text of an existing library to its own table', async () => {
  const db = await getDb();
  await upsertItems([item('a'), item('b', { contentHtml: '' })]);
  await db.execAsync(`
    ALTER TABLE items ADD COLUMN content_html TEXT NOT NULL DEFAULT '';
    UPDATE items SET content_html = coalesce((SELECT html FROM item_bodies WHERE item_id = items.id), '');
    DROP TRIGGER items_deleted; DROP TRIGGER items_renamed; DROP TABLE item_bodies;
    PRAGMA user_version = 4;
  `);
  await migrate(db);
  expect(await db.getFirstAsync('PRAGMA user_version')).toEqual({ user_version: 5 });
  expect((await getItem('a'))?.contentHtml).toBe('<p>a</p>');
  expect((await getItem('b'))?.contentHtml).toBe('');
  expect(await bodies()).toEqual(['a']);
  expect(await storageStats()).toEqual({ items: 2, bodyChars: 8 });
});

it('drops the text with its article, and keeps it when the article gets another id', async () => {
  await upsertItems([item('a'), item('b')]);
  await (await getDb()).runAsync('UPDATE items SET id = ? WHERE id = ?', 'c', 'a');
  await deleteItemsLocal(['b']);
  expect(await bodies()).toEqual(['c']);
  expect((await getItem('c'))?.contentHtml).toBe('<p>a</p>');
  await clearAllData();
  expect(await bodies()).toEqual([]);
});

it('says nothing when a sync brings what is already here', async () => {
  const all = [item('a', { tidyState: 'tidied' }), item('b')];
  await upsertItems(all);
  const again = all.map((i) => ({ ...lean(i), tidyState: undefined }));
  expect(await announced(() => takeServerItems(again, 0, always))).toEqual([]);
  expect((await getItem('a'))?.tidyState).toBe('tidied');
  expect(await announced(() => takeServerItems([{ ...again[0], title: 'New' }, again[1]], 0, always))).toEqual(['items']);
  expect(await getItem('a')).toMatchObject({ title: 'New', contentHtml: '<p>a</p>' });

  await takeServerFolders([{ id: 'f', name: 'F' }], 0, always);
  expect(await announced(() => takeServerFolders([{ id: 'f', name: 'F' }], 0, always))).toEqual([]);
  expect(await announced(() => takeServerFolders([{ id: 'f', name: 'G' }], 0, always))).toEqual(['folders']);
  expect(await listFolders()).toEqual([{ id: 'f', name: 'G' }]);

  const list = { id: 'c', name: 'Later', isUpNext: false, articleIds: ['a'] };
  expect(await announced(() => takeServerCollections([list], 0))).toEqual(['collections']);
  expect(await announced(() => takeServerCollections([list], 0))).toEqual([]);
});

it('downloads text without disturbing the lists', async () => {
  await upsertItems([lean(item('a')), lean(item('b')), item('c')]);
  expect((await idsMissingText()).sort()).toEqual(['a', 'b']);
  expect(await announced(() => fillMissingText([item('a'), item('c', { contentHtml: '<p>late</p>' }), item('gone')]))).toEqual(['bodies']);
  expect((await getItem('a'))?.contentHtml).toBe('<p>a</p>');
  expect((await getItem('c'))?.contentHtml).toBe('<p>c</p>'); // text that was here stays
  expect(await bodies()).toEqual(['a', 'c']);
  expect(await announced(() => fillMissingText([item('b', { wordCount: 9 })]))).toEqual(['items', 'bodies']);
  expect((await getItem('b'))?.wordCount).toBe(9);
});

it('replaces the text only for an article that is here', async () => {
  await upsertItems([item('a')]);
  expect(await saveText('gone', textOf(item('gone')))).toBe(false);
  await applyServerCopy('gone', item('gone'));
  expect(await bodies()).toEqual(['a']);
  await applyServerCopy('a', item('a', { contentHtml: '' }));
  expect((await getItem('a'))?.contentHtml).toBe('<p>a</p>');
  await applyServerCopy('a', item('a', { contentHtml: '<p>tidy</p>' }));
  expect((await getItem('a'))?.contentHtml).toBe('<p>tidy</p>');
});
