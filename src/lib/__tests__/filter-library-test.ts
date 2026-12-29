/** Library sorting, search and filters against the real local db. */
import type { Highlight, LibraryItem } from '@/lib/api/types';
import { clearAllData } from '@/lib/db';
import { listItems, upsertItems, type ItemFilter } from '@/lib/db/items';
import { SORTS, likePattern } from '@/lib/filter-library';

jest.mock('expo-sqlite', () => jest.requireActual('@/lib/testing/fake-sqlite'));

const item = (id: string, patch: Partial<LibraryItem> = {}): LibraryItem => ({
  id, url: `https://e.test/${id}`, canonicalUrl: `https://e.test/${id}`, title: id, author: '', siteName: '', source: 'blog',
  wordCount: 10, readingMinutes: 1, excerpt: '', contentHtml: '<p>body</p>', heroImage: null, published: null, savedAt: 1,
  archived: false, tags: [], folderId: null, highlights: [], favorited: false, note: '', ...patch,
});
const highlight = (text: string, note = ''): Highlight => ({ id: 'h-id', text, note, createdAt: 1, color: 'vermilion' });

const ids = async (filter: Partial<ItemFilter> = {}) => (await listItems({ view: 'inbox', ...filter })).map((i) => i.id);
const find = (query: string) => ids({ query });

beforeEach(() => clearAllData());

describe('sorting', () => {
  beforeEach(() =>
    upsertItems([
      item('a', { title: 'zebra', savedAt: 1, readingMinutes: 5 }),
      item('b', { title: 'Éclair', savedAt: 3, readingMinutes: 9 }),
      item('c', { title: 'apple', savedAt: 2, readingMinutes: 5 }),
      item('d', { title: 'Fig', savedAt: 4, readingMinutes: 1 }),
    ]),
  );

  it.each([
    ['newest', 'dbca'],
    ['oldest', 'acbd'],
    ['longest', 'bcad'],
    ['shortest', 'dcab'],
    ['title', 'cbda'],
  ] as const)('%s', async (sort, order) => {
    expect((await ids({ sort })).join('')).toBe(order);
  });

  it('is newest first unless asked, and every order has a label', async () => {
    expect((await ids()).join('')).toBe('dbca');
    expect(SORTS.map((s) => s.id)).toEqual(['newest', 'oldest', 'longest', 'shortest', 'title']);
  });
});

describe('search', () => {
  it.each<[string, Partial<LibraryItem>]>([
    ['title', { title: 'About Needles' }],
    ['author', { author: 'Needle Smith' }],
    ['site', { siteName: 'needle.example' }],
    ['excerpt', { excerpt: 'a needle here' }],
    ['note', { note: 'my needle' }],
    ['tag', { tags: ['x', 'Needles'] }],
    ['highlight', { highlights: [highlight('other'), highlight('the needle')] }],
    ['highlight note', { highlights: [highlight('other', 'needle?')] }],
  ])('looks in the %s', async (_field, patch) => {
    await upsertItems([item('hit', patch), item('miss')]);
    expect(await find(' NEEDLE ')).toEqual(['hit']);
  });

  it('leaves out the body, the address and how highlights are stored', async () => {
    await upsertItems([item('x', { title: 'Plain', highlights: [highlight('quote')] })]);
    for (const q of ['body', 'e.test', 'vermilion', 'h-id', 'createdAt', '["']) expect(await find(q)).toEqual([]);
  });

  it('matches a phrase as typed, also across neighbouring fields', async () => {
    await upsertItems([
      item('x', { title: 'Deep Work', author: 'Cal Newport', excerpt: 'e', note: 'last', tags: ['one', 'two'], highlights: [highlight('three', 'four'), highlight('five')] }),
      item('y', { title: 'Untagged', note: 'end', highlights: [highlight('start')] }),
    ]);
    for (const q of ['work cal', 'last one two three four five']) expect(await find(q)).toEqual(['x']);
    expect(await find('end start')).toEqual(['y']);
    expect(await find('work newport')).toEqual([]);
  });

  it('takes %, _ and \\ literally', async () => {
    await upsertItems([item('pct', { title: '100% sure' }), item('under', { title: 'snake_case' }), item('slash', { title: 'C:\\temp' }), item('plain', { title: '1000 snakeXcase' })]);
    expect(await find('100%')).toEqual(['pct']);
    expect(await find('%')).toEqual(['pct']);
    expect(await find('snake_case')).toEqual(['under']);
    expect(await find('_')).toEqual(['under']);
    expect(await find('\\')).toEqual(['slash']);
  });

  it('finds quotes and line breaks inside highlights', async () => {
    await upsertItems([item('x', { highlights: [highlight('she said "no"\nand left')] })]);
    expect(await find('said "no"')).toEqual(['x']);
    expect(await find('"no"\nand')).toEqual(['x']);
  });

  it('ignores case for accented and other letters, but not the accent', async () => {
    await upsertItems([item('fr', { title: 'ÉCOLE' }), item('en', { title: 'ecole' }), item('ru', { title: 'Привет' }), item('jp', { title: '日本語' })]);
    expect(await find('école')).toEqual(['fr']);
    expect(await find('ecole')).toEqual(['en']);
    expect(await find('ПРИВЕТ')).toEqual(['ru']);
    expect(await find('日本')).toEqual(['jp']);
    expect(likePattern('Né 日_')).toBe('n_ 日\\_');
  });

  it('works together with the other filters', async () => {
    await upsertItems([item('a', { note: 'x1', folderId: 'f' }), item('b', { note: 'x1' }), item('c', { note: 'x1', archived: true })]);
    expect(await ids({ query: 'x1', folder: 'f' })).toEqual(['a']);
    expect(await ids({ query: 'x1', view: 'archive' })).toEqual(['c']);
  });
});

describe('filters', () => {
  beforeEach(() =>
    upsertItems([
      item('a', { savedAt: 5, folderId: 'f', tags: ['AI', 'c_t'], favorited: true }),
      item('b', { savedAt: 4, tags: ['ai tools', 'cat'] }),
      item('c', { savedAt: 3, folderId: 'g', tags: ['Été'] }),
      item('d', { savedAt: 2 }),
      item('e', { savedAt: 1, archived: true, favorited: true }),
    ]),
  );

  it('Unfiled shows articles in no folder', async () => {
    expect(await ids({ folder: 'none' })).toEqual(['b', 'd']);
    expect(await ids({ folder: 'none', view: 'archive' })).toEqual(['e']);
    expect(await ids({ folder: 'f' })).toEqual(['a']);
    expect(await ids({ folder: 'all' })).toEqual(['a', 'b', 'c', 'd']);
  });

  it('Favorites narrows the open tab', async () => {
    expect(await ids({ favoritesOnly: true })).toEqual(['a']);
    expect(await ids({ favoritesOnly: true, view: 'archive' })).toEqual(['e']);
  });

  it('matches a whole tag in any case, and Unsorted shows articles with none', async () => {
    expect(await ids({ tag: 'ai' })).toEqual(['a']);
    expect(await ids({ tag: 'C_T' })).toEqual(['a']);
    expect(await ids({ tag: 'éTÉ' })).toEqual(['c']);
    expect(await ids({ untagged: true })).toEqual(['d']);
  });
});
