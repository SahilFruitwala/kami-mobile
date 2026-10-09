import type { Highlight } from '@/lib/api/types';
import { applyHighlightOps, applyTagOps, MAX_TAGS } from '@/lib/item-ops';

const h = (id: string, text: string, createdAt: number): Highlight => ({ id, text, note: '', createdAt, color: 'vermilion' });

describe('applyTagOps', () => {
  it('adds case-insensitively without duplicates', () => {
    expect(applyTagOps(['AI'], [{ op: 'add', tag: 'ai' }, { op: 'add', tag: 'design' }])).toEqual(['AI', 'design']);
  });
  it('removes case-insensitively', () => {
    expect(applyTagOps(['AI', 'design'], [{ op: 'remove', tag: 'ai' }])).toEqual(['design']);
  });
  it('renames and merges into an existing tag', () => {
    expect(applyTagOps(['js', 'JavaScript'], [{ op: 'rename', from: 'js', to: 'javascript' }])).toEqual(['javascript']);
  });
  it(`caps at ${MAX_TAGS}`, () => {
    const ops = Array.from({ length: 20 }, (_, i) => ({ op: 'add' as const, tag: `t${i}` }));
    expect(applyTagOps([], ops)).toHaveLength(MAX_TAGS);
  });
});

describe('applyHighlightOps', () => {
  it('keeps newest first and de-duplicates by id or text', () => {
    const list = [h('b', 'second', 2)];
    const next = applyHighlightOps(list, [
      { op: 'add', highlight: h('c', 'third', 3) },
      { op: 'add', highlight: h('a', 'first', 1) },
      { op: 'add', highlight: h('z', 'second', 9) },
    ]);
    expect(next.map((x) => x.id)).toEqual(['c', 'b', 'a']);
  });
  it('restores a removed highlight in place', () => {
    const list = [h('c', 'c', 3), h('a', 'a', 1)];
    expect(applyHighlightOps(list, [{ op: 'add', highlight: h('b', 'b', 2) }]).map((x) => x.id)).toEqual(['c', 'b', 'a']);
  });
  it('updates colour and note, removes by id', () => {
    const list = [h('a', 'a', 1), h('b', 'b', 2)];
    const next = applyHighlightOps(list, [
      { op: 'update', id: 'a', color: 'bamboo', note: 'n' },
      { op: 'remove', id: 'b' },
    ]);
    expect(next).toEqual([{ ...h('a', 'a', 1), color: 'bamboo', note: 'n' }]);
  });
});
