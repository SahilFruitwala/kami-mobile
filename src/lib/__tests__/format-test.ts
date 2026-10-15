import { blankToNull, capitalize, plural, timeAgo } from '@/lib/format';
import { fromHighlightsKey, highlightsKey } from '@/lib/reader-html';

describe('format helpers', () => {
  it('capitalizes', () => {
    expect(capitalize('sepia')).toBe('Sepia');
    expect(capitalize('')).toBe('');
  });
  it('turns blank form values into null', () => {
    expect(blankToNull('  ')).toBeNull();
    expect(blankToNull(' Lisbon ')).toBe('Lisbon');
  });
  it('pluralizes', () => {
    expect(plural(1, 'article')).toBe('1 article');
    expect(plural(3, 'article')).toBe('3 articles');
  });
  it('formats ages compactly', () => {
    const now = Date.now();
    expect(timeAgo(now)).toBe('now');
    expect(timeAgo(now - 5 * 60_000)).toBe('5m');
    expect(timeAgo(now - 3 * 3_600_000)).toBe('3h');
    expect(timeAgo(now - 2 * 86_400_000)).toBe('2d');
  });
});

describe('highlightsKey', () => {
  it('round-trips and ignores fields that do not affect painting', () => {
    const list = [
      { id: 'a', text: 'one', color: 'sumi', note: 'ignored' },
      { id: 'b', text: 'two', color: 'bamboo' },
    ];
    const key = highlightsKey(list);
    expect(highlightsKey([{ id: 'a', text: 'one', color: 'sumi' }, list[1]])).toBe(key);
    expect(fromHighlightsKey(key)).toEqual([
      { id: 'a', text: 'one', color: 'sumi' },
      { id: 'b', text: 'two', color: 'bamboo' },
    ]);
  });
});
