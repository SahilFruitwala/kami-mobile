/** What to read next. */
import type { LibraryItem } from '@/lib/api/types';
import { clearAllData } from '@/lib/db';
import { listItems, patchItemLocal, upsertItems } from '@/lib/db/items';
import { nextInInbox } from '@/lib/next-article';

jest.mock('expo-sqlite', () => jest.requireActual('@/lib/testing/fake-sqlite'));

describe('nextInInbox', () => {
  const item = (id: string, savedAt: number, archived = false): LibraryItem => ({
    id, url: `https://e.test/${id}`, canonicalUrl: '', title: `Title ${id}`, author: '', siteName: '', source: 'blog',
    wordCount: 1, readingMinutes: 1, excerpt: '', contentHtml: '<p>x</p>', heroImage: null, published: null, savedAt,
    archived, tags: [], folderId: null, highlights: [], favorited: false, note: '',
  });
  beforeEach(clearAllData);

  it('goes to the next older unread article, then back to the newest', async () => {
    await upsertItems([item('new', 3), item('mid', 2), item('old', 1)]);
    expect(await nextInInbox('new')).toEqual({ id: 'mid', title: 'Title mid' });
    await patchItemLocal('mid', { archived: true });
    expect((await nextInInbox('new'))?.id).toBe('old');
    expect((await nextInInbox('old'))?.id).toBe('new');
    expect(await nextInInbox('mid')).toBeNull();
  });

  it('follows the order of the list on many small libraries, ties and wrap-around included', async () => {
    for (let n = 0; n < 40; n++) {
      await clearAllData();
      await upsertItems(Array.from({ length: 1 + (n % 12) }, (_, i) => item(`r${i}`, (i * 7 + n) % 4, (i * 5 + n) % 3 === 0)));
      const ids = (await listItems({ view: 'inbox' })).map((i) => i.id);
      for (const [at, id] of ids.entries()) {
        const next = ids[at + 1] ?? ids[0];
        expect((await nextInInbox(id))?.id ?? null).toBe(next === id ? null : next);
      }
    }
  });

  it('has nothing to offer when this is the only one', async () => {
    await upsertItems([item('only', 1)]);
    expect(await nextInInbox('only')).toBeNull();
  });
});
