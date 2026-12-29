import { activeHeadingIndex, tocDepth, tocEntries } from '../reader-toc';

const h = (tagName: string, textContent: string | null) => ({ tagName, textContent });

describe('tocEntries', () => {
  it('lists headings in order with their level and tidied text', () => {
    expect(tocEntries([h('H2', '  First\n  part '), h('H3', 'Detail'), h('H4', 'Fine print')])).toEqual([
      { id: 'toc-0', text: 'First part', level: 2 },
      { id: 'toc-1', text: 'Detail', level: 3 },
      { id: 'toc-2', text: 'Fine print', level: 4 },
    ]);
  });

  it('skips blank headings without renumbering the rest', () => {
    const entries = tocEntries([h('H2', 'A'), h('H2', ' \n '), h('H2', 'B'), h('H2', null), h('H2', 'C')]);
    expect(entries.map((e) => e.id)).toEqual(['toc-0', 'toc-2', 'toc-4']);
  });

  it('is empty with fewer than three usable headings', () => {
    expect(tocEntries([])).toEqual([]);
    expect(tocEntries([h('H2', 'A'), h('H2', 'B'), h('H2', ' ')])).toEqual([]);
  });
});

describe('activeHeadingIndex', () => {
  it('is -1 before the first heading reaches the line', () => {
    expect(activeHeadingIndex([200, 900], 72)).toBe(-1);
    expect(activeHeadingIndex([], 72)).toBe(-1);
  });

  it('picks the last heading at or above the line', () => {
    expect(activeHeadingIndex([-500, 72, 73], 72)).toBe(1);
    expect(activeHeadingIndex([-500, -20, 400], 72)).toBe(1);
  });

  it('stays on the last heading to the end of the article', () => {
    expect(activeHeadingIndex([-900, -500, -100], 72)).toBe(2);
  });
});

describe('tocDepth', () => {
  it('counts from the shallowest heading present', () => {
    const entries = tocEntries([h('H4', 'A'), h('H3', 'B'), h('H4', 'C')]);
    expect(entries.map((e) => tocDepth(entries, e))).toEqual([1, 0, 1]);
  });
});
