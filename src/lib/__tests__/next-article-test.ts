/** What to read next. The first describe is ported from the web's tests/filter-library.test.mjs. */
import type { LibraryItem } from '@/lib/api/types';
import { clearAllData } from '@/lib/db';
import { patchItemLocal, upsertItems } from '@/lib/db/items';
import { nextInInbox, nextInQueue } from '@/lib/next-article';

jest.mock('expo-sqlite', () => jest.requireActual('@/lib/testing/fake-sqlite'));

type Row = { id: string; savedAt: number; archived: boolean };
const row = (id: string, savedAt: number, archived = false): Row => ({ id, savedAt, archived });

/** The web's old implementation, kept as the reference. */
function reference(library: Row[], id: string) {
  const sorted = library.filter((r) => !r.archived).sort((a, b) => b.savedAt - a.savedAt);
  const idx = sorted.findIndex((r) => r.id === id);
  return idx >= 0 ? (sorted[idx + 1] ?? sorted[0] ?? null) : null;
}

describe('nextInQueue', () => {
  it('matches the sort-based version, including ties and wrap-around', () => {
    const lib = [row('a', 5), row('b', 9), row('c', 5), row('d', 1, true), row('e', 7), row('f', 5)];
    for (const id of ['a', 'b', 'c', 'd', 'e', 'f', 'missing']) expect(nextInQueue(lib, id)).toBe(reference(lib, id));
  });

  it('matches on many small libraries', () => {
    for (let n = 0; n < 200; n++) {
      const lib = Array.from({ length: 1 + (n % 12) }, (_, i) => row(`r${i}`, (i * 7 + n) % 4, (i * 5 + n) % 3 === 0));
      for (const r of lib) expect(nextInQueue(lib, r.id)).toBe(reference(lib, r.id));
    }
  });
});

describe('nextInInbox', () => {
  const item = (id: string, savedAt: number): LibraryItem => ({
    id, url: `https://e.test/${id}`, canonicalUrl: '', title: `Title ${id}`, author: '', siteName: '', source: 'blog',
    wordCount: 1, readingMinutes: 1, excerpt: '', contentHtml: '<p>x</p>', heroImage: null, published: null, savedAt,
    archived: false, tags: [], folderId: null, highlights: [], favorited: false, note: '',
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

  it('has nothing to offer when this is the only one', async () => {
    await upsertItems([item('only', 1)]);
    expect(await nextInInbox('only')).toBeNull();
  });
});
