import { libraryApi } from '@/lib/api/library';
import * as items from '@/lib/db/items';
import { itemIdsWithPendingWrites } from '@/lib/db/outbox';
import { ensureArticle } from '@/lib/review-article';

jest.mock('@/lib/api/library', () => ({ libraryApi: { items: { get: jest.fn() } } }));
jest.mock('@/lib/db/items', () => ({ getItem: jest.fn(async () => null), upsertItems: jest.fn(async () => undefined) }));
jest.mock('@/lib/db/outbox', () => ({ itemIdsWithPendingWrites: jest.fn(async () => new Set()) }));

const get = jest.mocked(libraryApi.items.get);
const { getItem, upsertItems } = jest.mocked(items);
const row = { id: 'a', title: 'Old post' } as items.LocalItem;

beforeEach(() => jest.clearAllMocks());

describe('ensureArticle', () => {
  it('opens a local article without asking the server', async () => {
    getItem.mockResolvedValueOnce(row);
    await expect(ensureArticle('a')).resolves.toBe(true);
    expect(get).not.toHaveBeenCalled();
  });

  it('fetches one that has not synced yet', async () => {
    get.mockResolvedValueOnce(row);
    await expect(ensureArticle('a')).resolves.toBe(true);
    expect(upsertItems).toHaveBeenCalledWith([{ ...row, pending: false }]);
  });

  it('says so when the article is gone, here or on the server', async () => {
    get.mockResolvedValueOnce(null);
    await expect(ensureArticle('a')).resolves.toBe(false);
    jest.mocked(itemIdsWithPendingWrites).mockResolvedValueOnce(new Set(['a']));
    await expect(ensureArticle('a')).resolves.toBe(false);
    expect(get).toHaveBeenCalledTimes(1);
    expect(upsertItems).not.toHaveBeenCalled();
  });

  it('passes a failed request on', async () => {
    get.mockRejectedValueOnce(new Error('offline'));
    await expect(ensureArticle('a')).rejects.toThrow('offline');
  });
});
