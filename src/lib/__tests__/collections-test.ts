import {
  COLLECTION_LIMITS,
  addToOrder,
  anchorsAfter,
  anchorsAt,
  applyCollectionOp,
  cleanCollectionName,
  dropArticle,
  moveInOrder,
  nextInCollection,
  placesOf,
  replaceArticle,
  upNextOf,
  viewCollection,
  type Anchors,
  type Collection,
  type CollectionOp,
} from '@/lib/collections';
import { articlesIn, renameArticles, replayOnCollections } from '@/lib/collection-ops';
import type { OutboxOp } from '@/lib/db/outbox';

/** Ported from web `tests/collections.test.mjs`. */

const col = (articleIds: string[], extra: Partial<Collection> = {}): Collection => ({
  id: 'c',
  name: 'C',
  isUpNext: false,
  articleIds,
  ...extra,
});
const lib = (...rows: string[]) =>
  new Map(
    rows
      .map((r) => (r.endsWith('*') ? r.slice(0, -1) : r))
      .map((id, i) => [id, { id, archived: rows[i]!.endsWith('*') }]),
  );
const run = (list: Collection[], ...ops: CollectionOp[]) => ops.reduce(applyCollectionOp, list);

describe('placing by intent', () => {
  it('puts an article after another, or first', () => {
    expect(moveInOrder(['a', 'b', 'c'], 'a', ['c'])).toEqual(['b', 'c', 'a']);
    expect(moveInOrder(['a', 'b', 'c'], 'c', [null])).toEqual(['c', 'a', 'b']);
  });

  it('falls back to what was above a missing neighbour, and stays put when nothing is left', () => {
    expect(moveInOrder(['a', 'b', 'd'], 'd', ['gone', 'a'])).toEqual(['a', 'd', 'b']);
    expect(moveInOrder(['a', 'b'], 'b', ['gone'])).toEqual(['a', 'b']);
    expect(addToOrder(['a', 'b'], ['x'], ['gone'])).toEqual(['a', 'b', 'x']);
  });

  it('never lists an article twice', () => {
    expect(addToOrder(['a', 'b'], ['b', 'x', 'x'])).toEqual(['a', 'b', 'x']);
  });

  it('carries a bounded number of neighbours, and the top only when it is really next', () => {
    const order = Array.from({ length: 100 }, (_, i) => `n${i}`);
    expect(anchorsAt(order, 90).length <= COLLECTION_LIMITS.anchors).toBeTruthy();
    expect(anchorsAt(order, 19).length <= COLLECTION_LIMITS.anchors).toBeTruthy();
    expect(anchorsAt(order, 90)[0]).toBe('n89');
    expect(anchorsAt(order, 90).includes(null)).toBe(false);
    expect(anchorsAt(order, 2)).toEqual(['n1', 'n0', null]);
    expect(anchorsAfter(['a', 'b', 'c'], 'a', 'b')).toEqual(['b', null]);
    expect(anchorsAfter(['a'], 'a', 'gone')).toBe(null);
  });

  it('two moves of different articles come out the same in either order', () => {
    const start = [col(['a', 'b', 'c', 'd', 'e'])];
    const x: CollectionOp = { kind: 'collectionMove', id: 'c', articleId: 'e', after: [null] };
    const y: CollectionOp = { kind: 'collectionMove', id: 'c', articleId: 'b', after: ['d', 'c', 'a', null] };
    expect(run(start, x, y)[0].articleIds).toEqual(['e', 'a', 'c', 'd', 'b']);
    expect(run(start, y, x)[0].articleIds).toEqual(['e', 'a', 'c', 'd', 'b']);
  });
});

describe('collection ops', () => {
  it('replaying a whole session changes nothing', () => {
    const ops: CollectionOp[] = [
      { kind: 'collectionCreate', collection: { id: 'n', name: 'New' } },
      { kind: 'collectionAdd', id: 'n', articleIds: ['a', 'b', 'c'] },
      { kind: 'collectionPatch', id: 'n', patch: { upNext: true } },
      { kind: 'collectionMove', id: 'n', articleId: 'c', after: [null] },
      { kind: 'collectionRemove', id: 'n', articleId: 'b' },
    ];
    const once = run([col(['z'], { isUpNext: true })], ...ops);
    expect(once[1].articleIds).toEqual(['c', 'a']);
    expect(upNextOf(once)).toMatchObject({ id: 'n' });
    expect(once[0].isUpNext).toBe(false);
    const again = run(once, ...ops);
    expect(again[1].articleIds).toEqual(['c', 'a']);
    expect(again.length).toBe(2);
  });

  it("ignores ops it doesn't know", () => {
    const list = [col(['a'])];
    expect(applyCollectionOp(list, { kind: 'collectionShare', id: 'c' } as unknown as CollectionOp)).toBe(list);
  });

  it('puts several removed articles back where they were, in any sequence', () => {
    for (const sequence of ['bcd', 'bdc', 'cbd', 'cdb', 'dbc', 'dcb']) {
      let list = [col(['a', 'b', 'c', 'd', 'e'])];
      const places: Record<string, Anchors> = {};
      for (const id of ['b', 'c', 'd']) {
        places[id] = placesOf(list, id)[0].after;
        list = run(list, { kind: 'collectionRemove', id: 'c', articleId: id });
      }
      for (const id of sequence) {
        list = run(list, { kind: 'collectionAdd', id: 'c', articleIds: [id], after: places[id] });
      }
      expect(list[0].articleIds).toEqual(['a', 'b', 'c', 'd', 'e']);
    }
  });

  it("gives a merged article's place to the survivor, once", () => {
    expect(replaceArticle([col(['a', 'b', 'c'])], 'b', 'x')[0].articleIds).toEqual(['a', 'x', 'c']);
    expect(replaceArticle([col(['a', 'b', 'c'])], 'c', 'a')[0].articleIds).toEqual(['a', 'b']);
  });

  it('drops a deleted article everywhere', () => {
    const list = dropArticle([col(['a', 'b']), col(['b'], { id: 'd' })], 'b');
    expect(list.map((c) => c.articleIds)).toEqual([['a'], []]);
  });

  it('cleans names', () => {
    expect(cleanCollectionName('  Week \n end  ')).toBe('Week end');
    expect(cleanCollectionName('x'.repeat(200)).length).toBe(COLLECTION_LIMITS.name);
    expect(cleanCollectionName('a\0b\u001b\u0085c')).toBe('abc');
    expect(cleanCollectionName(' \0 ')).toBe('');
  });
});

describe('what to read next', () => {
  it('skips read articles without moving them, and comes back when one is unarchived', () => {
    const c = col(['a', 'b', 'c']);
    const view = viewCollection(c, lib('a*', 'b', 'c'), true);
    expect(view.rows.map((r) => r.id)).toEqual(['a', 'b', 'c']);
    expect(view.next).toMatchObject({ id: 'b' });
    expect(viewCollection(c, lib('a', 'b', 'c'), true).next).toMatchObject({ id: 'a' });
  });

  it('is nothing when all is read or it is empty', () => {
    expect(viewCollection(col(['a']), lib('a*'), true).next).toBe(null);
    expect(viewCollection(col([]), lib('a'), true).next).toBe(null);
  });

  it('waits for a row that is on its way rather than naming a later one', () => {
    const c = col(['old', 'b']);
    expect(viewCollection(c, lib('b'), false).next).toBe('loading');
    expect(viewCollection(c, lib('b'), true).next).toMatchObject({ id: 'b' });
    expect(viewCollection(col(['b', 'old']), lib('b'), false).next).toMatchObject({ id: 'b' });
  });

  it('carries on from the article being read, then wraps to what was skipped', () => {
    const c = col(['a', 'b', 'c']);
    expect(nextInCollection(c, lib('a', 'b', 'c'), 'b')).toMatchObject({ id: 'c' });
    expect(nextInCollection(c, lib('a', 'b', 'c'), 'c')).toMatchObject({ id: 'a' });
    expect(nextInCollection(c, lib('a*', 'b', 'c*'), 'b')).toBe(null);
    expect(nextInCollection(c, lib('a', 'z'), 'z')).toBe(null);
  });
});

describe('queued changes over fresh collections', () => {
  it("deleting then restoring keeps the article's place", () => {
    const ops: OutboxOp[] = [
      { kind: 'item.delete', itemId: 'b' },
      { kind: 'item.upsert', itemId: 'b' },
      { kind: 'collectionAdd', id: 'c', articleIds: ['b'], after: ['a', null] },
    ];
    expect(replayOnCollections([col(['a', 'b', 'z'])], ops)[0].articleIds).toEqual(['a', 'b', 'z']);
  });

  it('follows an article to its new id in every op that names it', () => {
    const to = (id: string) => (id === 'old' ? 'new' : id);
    const ops: CollectionOp[] = [
      { kind: 'collectionAdd', id: 'c', articleIds: ['old'], after: ['old', null] },
      { kind: 'collectionMove', id: 'c', articleId: 'old', after: ['old', null] },
      { kind: 'collectionRemove', id: 'c', articleId: 'old' },
      { kind: 'collectionReplace', from: 'old', to: 'x' },
      { kind: 'collectionReplace', from: 'x', to: 'old' },
    ];
    for (const op of ops) {
      const text = JSON.stringify(renameArticles(op, to));
      expect(!text.includes('"old"') && text.includes('"new"')).toBeTruthy();
      expect(articlesIn(op).includes('old')).toBeTruthy();
      expect(renameArticles(op, (id) => id)).toBe(op);
    }
  });
});
