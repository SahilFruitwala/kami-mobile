import { moveCollectionPlaces } from '@/lib/collection-hooks';
import { getDb } from '@/lib/db';
import * as items from '@/lib/db/items';
import type { ItemSummary } from '@/lib/db/items';
import { enqueueAll } from '@/lib/db/outbox';
import { mergeDuplicates, planMerge } from '@/lib/library-merge';
import { flushOutbox } from '@/lib/sync/outbox-runner';

jest.mock('@/lib/db', () => ({ getDb: jest.fn() }));
jest.mock('@/lib/db/items', () => ({ listItems: jest.fn(), patchItemsLocal: jest.fn(), deleteItemsLocal: jest.fn() }));
jest.mock('@/lib/db/outbox', () => ({ enqueueAll: jest.fn() }));
jest.mock('@/lib/sync/outbox-runner', () => ({ flushOutbox: jest.fn(async () => undefined) }));
jest.mock('@/lib/collection-hooks', () => ({ moveCollectionPlaces: jest.fn(async () => []) }));

const row = (id: string, savedAt: number, over: Partial<ItemSummary> = {}): ItemSummary => ({
  id, url: 'https://a.test', canonicalUrl: 'https://a.test', title: 'A', author: '', siteName: '', source: 'blog', wordCount: 100,
  readingMinutes: 1, excerpt: '', heroImage: null, published: null, savedAt, archived: false, tags: [], folderId: null, highlights: [],
  favorited: false, note: '', pending: false, ...over,
});
const mark = (id: string, text: string, createdAt: number) => ({ id, text, note: '', createdAt, color: 'sumi' as const });

describe('planMerge', () => {
  it('keeps the oldest and combines the rest into it, as the web does', () => {
    const plan = planMerge([
      row('new', 3, { tags: ['B', 'c'], highlights: [mark('3', 'three', 30), mark('x', 'one', 99)], favorited: true, note: 'mine', folderId: 'f2', archived: true }),
      row('old', 1, { tags: ['a', 'b'], highlights: [mark('1', 'one', 10)] }),
      row('mid', 2, { folderId: 'f1' }),
    ])!;
    expect(plan.keep.id).toBe('old');
    expect(plan.drops.map((d) => d.id)).toEqual(['mid', 'new']);
    // Not `archived`: the survivor stays where it is.
    expect(plan.patch).toEqual({ tags: ['a', 'b', 'c'], highlights: [mark('3', 'three', 30), mark('1', 'one', 10)], favorited: true, note: 'mine', folderId: 'f1' });
    expect(plan.lost).toEqual({ tags: 0, highlights: 0, notes: 0 });
  });

  it("never replaces the survivor's own note or folder, and says a note is lost", () => {
    const plan = planMerge([row('old', 1, { note: 'keep', folderId: 'f1' }), row('new', 2, { note: 'other', folderId: 'f2' })])!;
    expect(plan.patch).toEqual({});
    expect(plan.lost.notes).toBe(1);
  });

  it('sends the same patch when an interrupted merge is repeated', () => {
    const old = row('old', 1);
    const copy = row('new', 2, { tags: ['t'], note: 'n', folderId: 'f', favorited: true, highlights: [mark('1', 'one', 1)] });
    const first = planMerge([old, copy])!.patch;
    expect(planMerge([{ ...old, ...first } as ItemSummary, copy])!.patch).toEqual(first);
  });

  it("stays within the server's limits and counts what doesn't fit", () => {
    const many = (p: string, n: number) => Array.from({ length: n }, (_, i) => mark(`${p}${i}`, `${p}${i}`, i));
    const plan = planMerge([
      row('old', 1, { highlights: many('a', 50), tags: ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10'] }),
      row('new', 2, { highlights: [...many('b', 40), mark('long', 'x'.repeat(900), 1000)], tags: ['11', '12', '13'] }),
    ])!;
    expect(plan.patch.highlights).toHaveLength(80);
    expect(plan.patch.highlights![0].text).toHaveLength(800);
    expect(plan.patch.tags).toHaveLength(12);
    expect(plan.lost).toEqual({ tags: 1, highlights: 11, notes: 0 });
  });

  it('keeps the oldest copy that has text over a bare link', () => {
    const link = row('link', 1, { wordCount: 21, excerpt: 'Saved as a link. Paste the article…', tags: ['t'] });
    const plan = planMerge([row('newest', 3), row('text', 2), link])!;
    expect(plan.keep.id).toBe('text');
    expect(plan.patch.tags).toEqual(['t']);
    expect(planMerge([link, row('stub', 2, { wordCount: 0 })])!.keep.id).toBe('link');
  });

  it('has nothing to do for a single article', () => {
    expect(planMerge([row('a', 1)])).toBeNull();
  });
});

describe('mergeDuplicates', () => {
  const mockItems = jest.mocked(items);
  const calls: string[] = [];
  const queued = jest.fn(async (): Promise<unknown> => null);

  beforeEach(() => {
    jest.clearAllMocks();
    calls.length = 0;
    queued.mockResolvedValue(null);
    jest.mocked(getDb).mockResolvedValue({ getFirstAsync: queued } as never);
    mockItems.listItems.mockImplementation(async ({ view }) => (view === 'archive' ? [row('old', 1, { archived: true })] : [row('other', 5), row('new', 2, { tags: ['t'] })]));
    mockItems.patchItemsLocal.mockImplementation(async () => void calls.push('patch'));
    mockItems.deleteItemsLocal.mockImplementation(async () => void calls.push('delete'));
    jest.mocked(enqueueAll).mockImplementation(async () => void calls.push('queue'));
  });

  it("queues the survivor's patch, then collections, then the deletes, all at once", async () => {
    const op = { kind: 'collectionReplace' as const, from: 'new', to: 'old' };
    jest.mocked(moveCollectionPlaces).mockResolvedValueOnce([op]);
    await expect(mergeDuplicates(['new', 'old'])).resolves.toBe(1);
    expect(calls).toEqual(['patch', 'queue', 'delete']);
    expect(moveCollectionPlaces).toHaveBeenCalledWith(['new'], 'old');
    expect(enqueueAll).toHaveBeenCalledWith([{ kind: 'item.patch', itemId: 'old', patch: { tags: ['t'] } }, op, { kind: 'item.delete', itemId: 'new', mergedInto: 'old' }]);
    expect(mockItems.deleteItemsLocal).toHaveBeenCalledWith(['new']);
    expect(flushOutbox).toHaveBeenCalledTimes(1);
  });

  it('does nothing when the other copy is already gone', async () => {
    await expect(mergeDuplicates(['new', 'deleted elsewhere'])).resolves.toBe(0);
    expect(calls).toEqual([]);
  });

  it('waits for writes already queued for the survivor, and changes nothing if they stay', async () => {
    queued.mockResolvedValue({ seq: 1 });
    await expect(mergeDuplicates(['new', 'old'])).rejects.toThrow('still syncing');
    expect(calls).toEqual([]);
    queued.mockResolvedValueOnce({ seq: 1 }).mockResolvedValueOnce(null);
    await expect(mergeDuplicates(['new', 'old'])).resolves.toBe(1);
  });
});
