import * as items from '@/lib/db/items';
import * as outbox from '@/lib/db/outbox';
import { addHighlight, removeItems, renameTag, setArchived } from '@/lib/library-actions';
import { flushOutbox } from '@/lib/sync/outbox-runner';

jest.mock('@/lib/db/items', () => ({
  patchItemsLocal: jest.fn(async () => undefined),
  deleteItemsLocal: jest.fn(async () => undefined),
  itemsWithTag: jest.fn(),
  getItem: jest.fn(),
}));
jest.mock('@/lib/db/outbox', () => ({ enqueue: jest.fn(async () => undefined), enqueueAll: jest.fn(async () => undefined) }));
jest.mock('@/lib/sync/outbox-runner', () => ({ flushOutbox: jest.fn(async () => undefined) }));
jest.mock('@/lib/reader-images', () => ({ prefetchArticleImages: jest.fn() }));
jest.mock('@/lib/prefs', () => ({ usePrefs: { getState: () => ({ prefs: { offlineImages: false } }) } }));
jest.mock('expo-crypto', () => ({ randomUUID: () => 'uuid-1' }));

const mockItems = jest.mocked(items);
const mockOutbox = jest.mocked(outbox);
const mockFlush = jest.mocked(flushOutbox);

beforeEach(() => jest.clearAllMocks());

describe('library actions', () => {
  it('archives many articles with one local write and one queue write', async () => {
    await setArchived(['a', 'b', 'c'], true);
    expect(mockItems.patchItemsLocal).toHaveBeenCalledTimes(1);
    expect(mockItems.patchItemsLocal).toHaveBeenCalledWith([
      { id: 'a', patch: { archived: true } },
      { id: 'b', patch: { archived: true } },
      { id: 'c', patch: { archived: true } },
    ]);
    expect(mockOutbox.enqueueAll).toHaveBeenCalledTimes(1);
    expect(mockOutbox.enqueueAll).toHaveBeenCalledWith([
      { kind: 'item.patch', itemId: 'a', patch: { archived: true } },
      { kind: 'item.patch', itemId: 'b', patch: { archived: true } },
      { kind: 'item.patch', itemId: 'c', patch: { archived: true } },
    ]);
    expect(mockFlush).toHaveBeenCalledTimes(1);
  });

  it('renames a tag per article but writes in one batch', async () => {
    mockItems.itemsWithTag.mockResolvedValue([
      { id: 'a', tags: ['old', 'x'] },
      { id: 'b', tags: ['Old'] },
    ]);
    await renameTag('old', 'new');
    expect(mockItems.patchItemsLocal).toHaveBeenCalledWith([
      { id: 'a', patch: { tags: ['new', 'x'] } },
      { id: 'b', patch: { tags: ['new'] } },
    ]);
    const op = { op: 'rename', from: 'old', to: 'new' };
    expect(mockOutbox.enqueueAll).toHaveBeenCalledWith([
      { kind: 'item.patch', itemId: 'a', patch: { tagOps: [op] } },
      { kind: 'item.patch', itemId: 'b', patch: { tagOps: [op] } },
    ]);
  });

  it('skips the write entirely when nothing matches', async () => {
    mockItems.itemsWithTag.mockResolvedValue([]);
    await renameTag('old', 'new');
    expect(mockItems.patchItemsLocal).not.toHaveBeenCalled();
    expect(mockOutbox.enqueueAll).not.toHaveBeenCalled();
  });

  it('queues one delete per article', async () => {
    await removeItems(['a', 'b']);
    expect(mockItems.deleteItemsLocal).toHaveBeenCalledWith(['a', 'b']);
    expect(mockOutbox.enqueueAll).toHaveBeenCalledWith([
      { kind: 'item.delete', itemId: 'a' },
      { kind: 'item.delete', itemId: 'b' },
    ]);
  });

  it('adds a highlight only to an existing article', async () => {
    mockItems.getItem.mockResolvedValueOnce(null);
    await expect(addHighlight('gone', 'some text', 'sumi')).resolves.toBeNull();
    mockItems.getItem.mockResolvedValueOnce({ id: 'a', highlights: [] } as unknown as items.LocalItem);
    const h = await addHighlight('a', '  some   text ', 'sumi');
    expect(h).toMatchObject({ id: 'uuid-1', text: 'some text', color: 'sumi' });
    expect(mockItems.patchItemsLocal).toHaveBeenCalledWith([{ id: 'a', patch: { highlights: [h] } }]);
  });
});
