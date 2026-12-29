import type { Highlight, LibraryItem } from '@/lib/api/types';
import { listAllHighlights, upsertItems, type VaultSlip } from '@/lib/db/items';
import { NO_FILTER, citation, countSlips, describeShowing, filterSlips, isFiltered, slipsToCsv, slipsToMarkdown, type VaultFilter, type VaultSort } from '@/lib/vault';

jest.mock('expo-sqlite', () => jest.requireActual('@/lib/testing/fake-sqlite'));

const mark = (id: string, createdAt: number, extra: Partial<Highlight> = {}): Highlight => ({ id, text: `text ${id}`, note: '', createdAt, color: 'vermilion', ...extra });
const work = (id: string, savedAt: number, extra: Partial<VaultSlip['item']> = {}): VaultSlip['item'] => ({
  id, url: `https://e.test/${id}`, title: `Title ${id}`, author: '', siteName: '', savedAt, tags: [], favorited: false, ...extra,
});

const craft = work('craft', 30, { author: 'Ursula', siteName: 'Essays', tags: ['Writing', 'Slow'] });
const river = work('river', 20, { siteName: 'River Journal', tags: ['writing'] });
const bare = work('bare', 10);
const slips: VaultSlip[] = [
  { item: craft, highlight: mark('a', 100, { text: 'Patience is a tool', note: 'short' }) },
  { item: craft, highlight: mark('b', 300, { color: 'bamboo' }) },
  { item: river, highlight: mark('c', 200, { note: 'a much longer note', color: 'sumi' }) },
  { item: bare, highlight: mark('d', 400, { note: '  ' }) },
];
const ids = (filter: Partial<VaultFilter> = {}, sort: VaultSort = 'recent') => filterSlips(slips, { ...NO_FILTER, ...filter }, sort).map((s) => s.highlight.id);

describe('filterSlips', () => {
  it('sorts by date, note length or when the article was saved', () => {
    expect(ids()).toEqual(['d', 'b', 'c', 'a']);
    expect(ids({}, 'linked')).toEqual(['c', 'a', 'd', 'b']);
    expect(ids({}, 'source')).toEqual(['a', 'b', 'c', 'd']);
  });

  it.each([
    ['PATIENCE', ['a']],
    ['longer', ['c']],
    ['title craft', ['b', 'a']],
    ['ursula', ['b', 'a']],
    ['river journal', ['c']],
    ['slow', ['b', 'a']],
    ['  ', ['d', 'b', 'c', 'a']],
    ['nothing like it', []],
  ])('searches the passage, note, title, author, site and tags: %s', (query, expected) => {
    expect(ids({ query })).toEqual(expected);
  });

  it('filters by ink, tag, author and notes, together', () => {
    expect(ids({ ink: 'bamboo' })).toEqual(['b']);
    expect(ids({ tag: 'WRITING' })).toEqual(['b', 'c', 'a']);
    expect(ids({ author: 'ursula' })).toEqual(['b', 'a']);
    expect(ids({ notesOnly: true })).toEqual(['c', 'a']);
    expect(ids({ tag: 'writing', notesOnly: true, author: 'Ursula' })).toEqual(['a']);
    expect(ids({ tag: 'writing', ink: 'sumi', query: 'patience' })).toEqual([]);
  });

  it('finds every author it counts, also those named by site or unknown', () => {
    for (const { name, count } of countSlips(slips).authors) expect(ids({ author: name })).toHaveLength(count);
  });

  it('leaves its input alone', () => {
    ids({}, 'linked');
    expect(slips.map((s) => s.highlight.id)).toEqual(['a', 'b', 'c', 'd']);
  });
});

it('counts passages, articles, notes, tags and authors', () => {
  expect(countSlips(slips)).toEqual({
    passages: 4,
    articles: 3,
    notes: 2,
    tags: [{ tag: 'Writing', count: 3 }, { tag: 'Slow', count: 2 }],
    authors: [
      { name: 'Ursula', work: 'Title craft', count: 2 },
      { name: 'River Journal', work: 'Title river', count: 1 },
      { name: 'Unknown hand', work: 'Title bare', count: 1 },
    ],
  });
  expect(countSlips([])).toEqual({ passages: 0, articles: 0, notes: 0, tags: [], authors: [] });
});

it('says what is shown', () => {
  expect(isFiltered({ ...NO_FILTER, query: ' ' })).toBe(false);
  expect(describeShowing(4, 4, NO_FILTER)).toBe('Showing 4 of 4 slips');
  const all: VaultFilter = { query: 'ink ', ink: 'sumi', tag: 'slow', author: 'Ursula', notesOnly: true };
  expect(isFiltered(all)).toBe(true);
  expect(describeShowing(1, 4, all)).toBe('Showing 1 of 4 slips in sumi tagged #slow by Ursula with notes matching “ink”');
});

describe('export', () => {
  const noted = filterSlips(slips, { ...NO_FILTER, notesOnly: true }, 'recent');

  it('writes only the filtered slips, in the order shown, as Markdown', () => {
    expect(slipsToMarkdown(noted)).toBe(
      '# Highlight Vault — Inked Passages\n\n' +
        '> text c\n>\n> — River Journal, *Title river*\n\nMarginalia: a much longer note\n\n---\n\n' +
        '> Patience is a tool\n>\n> — Ursula, *Title craft*\n\nMarginalia: short\n',
    );
  });

  it('writes the same slips as CSV', () => {
    expect(slipsToCsv(noted)).toBe(
      'created_at,title,author,url,tags,passage,note\n' +
        '"1970-01-01T00:00:00.200Z","Title river","River Journal","https://e.test/river","writing","text c","a much longer note"\n' +
        '"1970-01-01T00:00:00.100Z","Title craft","Ursula","https://e.test/craft","Writing; Slow","Patience is a tool","short"\n',
    );
  });

  it('cites a passage', () => {
    expect(citation(slips[0])).toBe('“Patience is a tool” — Ursula, Title craft');
    expect(citation(slips[3])).toBe('“text d” — Unknown, Title bare');
  });
});

it('reads highlights with their articles from the database, highlight untouched', async () => {
  const row = (item: VaultSlip['item'], highlights: Highlight[]): LibraryItem => ({
    ...item, highlights, canonicalUrl: item.url, source: 'blog', wordCount: 1, readingMinutes: 1, excerpt: '', contentHtml: '',
    heroImage: null, published: null, archived: item.id === 'river', folderId: null, note: '',
  });
  await upsertItems([
    row(bare, []),
    row(river, [slips[2].highlight]),
    row({ ...craft, favorited: true }, [slips[0].highlight, slips[1].highlight]),
  ]);
  expect(await listAllHighlights()).toEqual([
    { item: { ...craft, favorited: true }, highlight: slips[0].highlight },
    { item: { ...craft, favorited: true }, highlight: slips[1].highlight },
    slips[2],
  ]);
});
