import type { ItemStatus, ShelfCard } from '@/lib/api/types';
import { loadWholeShelf, parseShelfSort, SHELF_MAX_PAGE, shelfSorts, sortNeedsAll, sortShelf } from '@/lib/shelves';

const card = (id: string, over: Partial<ShelfCard> = {}): ShelfCard => ({
  id,
  type: 'movie',
  title: id,
  imageUrl: null,
  status: 'to_try',
  subtitle: null,
  overview: null,
  year: null,
  createdAt: 0,
  completedAt: null,
  episodesWatched: null,
  totalEpisodes: null,
  lastEpisode: null,
  progressPercent: null,
  ...over,
});
const ids = (items: ShelfCard[]) => items.map((i) => i.id).join(' ');

describe('sortShelf', () => {
  // As the server lists them: newest first.
  const items = [
    card('a', { title: 'Zodiac', year: 2007, status: 'done', createdAt: 5 }),
    card('b', { title: 'arrival', year: null, status: 'to_try', createdAt: 4 }),
    card('c', { title: 'Brazil', year: 1985, status: 'abandoned', createdAt: 3 }),
    card('d', { title: 'Éclair', year: null, status: 'in_progress', createdAt: 2 }),
    card('e', { title: 'Dune', year: 2021, status: 'to_try', createdAt: 1 }),
  ];

  it('sorts by title whatever the case or accent', () => expect(ids(sortShelf(items, 'title', null))).toBe('b c e d a'));
  it('sorts by year, newest first, with missing years last in the order they came', () =>
    expect(ids(sortShelf(items, 'year', null))).toBe('e a c b d'));
  it('sorts by when things were added', () => expect(ids(sortShelf([...items].reverse(), 'added', null))).toBe('a b c d e'));
  it('groups by status, newest first inside each', () => expect(ids(sortShelf(items, 'status', null))).toBe('d b e a c'));
  it('leaves one status as the server lists it', () => {
    const wanted = items.filter((i) => i.status === 'to_try');
    expect(ids(sortShelf(wanted, 'status', 'to_try'))).toBe('b e');
  });
  it('does not touch the list it was given', () => {
    sortShelf(items, 'title', null);
    expect(ids(items)).toBe('a b c d e');
  });
});

describe('sort choice', () => {
  it('offers no year for places', () => {
    expect(shelfSorts('restaurant')).toEqual(['status', 'title', 'added']);
    expect(shelfSorts('book')).toEqual(['status', 'title', 'year', 'added']);
  });
  it('falls back to status for nothing, nonsense, or an order this shelf lacks', () => {
    expect(parseShelfSort('movie', null)).toBe('status');
    expect(parseShelfSort('movie', 'rating')).toBe('status');
    expect(parseShelfSort('place', 'year')).toBe('status');
    expect(parseShelfSort('movie', 'year')).toBe('year');
  });
  it('needs the whole shelf unless newest first is the order', () => {
    const cases: [Parameters<typeof sortNeedsAll>[0], ItemStatus | null, boolean][] = [
      ['title', 'done', true],
      ['year', null, true],
      ['status', null, true],
      ['status', 'done', false],
      ['added', null, false],
    ];
    for (const [sort, status, whole] of cases) expect(sortNeedsAll(sort, status)).toBe(whole);
  });
});

describe('loadWholeShelf', () => {
  const shelf = Array.from({ length: SHELF_MAX_PAGE * 2 + 5 }, (_, i) => card(`m${i}`, { year: i }));
  const serve = (rows: ShelfCard[]) => jest.fn(async ({ limit, offset }: { limit: number; offset: number }) => rows.slice(offset, offset + limit));

  it('reads every page, so the last row can sort first', async () => {
    const fetchPage = serve(shelf);
    const all = await loadWholeShelf(fetchPage);
    expect(fetchPage.mock.calls.map(([p]) => p.offset)).toEqual([0, SHELF_MAX_PAGE, SHELF_MAX_PAGE * 2]);
    expect(all).toHaveLength(shelf.length);
    expect(sortShelf(all, 'year', null)[0].id).toBe(shelf.at(-1)!.id);
  });
  it('stops after a shelf that ends on a full page', async () => {
    const all = await loadWholeShelf(serve(shelf.slice(0, SHELF_MAX_PAGE)));
    expect(all).toHaveLength(SHELF_MAX_PAGE);
  });
  it('keeps one of a row that slid onto the next page', async () => {
    let rows = shelf;
    const all = await loadWholeShelf(async ({ limit, offset }) => {
      const page = rows.slice(offset, offset + limit);
      if (offset === 0) rows = [card('new'), ...shelf];
      return page;
    });
    expect(all).toHaveLength(shelf.length);
  });
  it('stops if the server keeps sending the same page', async () => {
    const fetchPage = jest.fn(async () => shelf.slice(0, SHELF_MAX_PAGE));
    await expect(loadWholeShelf(fetchPage)).resolves.toHaveLength(SHELF_MAX_PAGE);
    expect(fetchPage).toHaveBeenCalledTimes(2);
  });
  it('fails rather than sort part of a shelf', async () => {
    const fetchPage = serve(shelf).mockResolvedValueOnce(shelf.slice(0, SHELF_MAX_PAGE)).mockRejectedValueOnce(new Error('offline'));
    await expect(loadWholeShelf(fetchPage)).rejects.toThrow('offline');
  });
  it('asks for no more once cancelled', async () => {
    const stop = new AbortController();
    const fetchPage = jest.fn(async () => (stop.abort(), shelf.slice(0, SHELF_MAX_PAGE)));
    await expect(loadWholeShelf(fetchPage, stop.signal)).rejects.toThrow();
    expect(fetchPage).toHaveBeenCalledTimes(1);
  });
});
