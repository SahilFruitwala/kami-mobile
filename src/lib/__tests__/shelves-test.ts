import { defaultStatus, httpUrl, SHELF_SEGMENTS, statusText, tabFromSegment } from '@/lib/shelves';

describe('shelf routing', () => {
  it('maps web URL segments to API types (series ↔ tv)', () => {
    expect(SHELF_SEGMENTS.tv).toBe('series');
    expect(tabFromSegment('series')).toBe('tv');
    expect(tabFromSegment('tv')).toBe('tv');
    expect(tabFromSegment('movies')).toBe('movie');
    expect(tabFromSegment('nope')).toBeNull();
  });
  it('words statuses per shelf', () => {
    expect(statusText('book', 'in_progress')).toBe('Reading');
    expect(statusText('movie', 'done')).toBe('Watched');
    expect(statusText('wishlist', 'to_try')).toBe('Wanted');
  });
  it('opens each shelf on its most useful filter', () => {
    expect(defaultStatus('movie')).toBe('to_try');
    expect(defaultStatus('book')).toBe('in_progress');
    expect(defaultStatus('wishlist')).toBeNull();
  });
  it('only accepts http(s) links', () => {
    expect(httpUrl('javascript:alert(1)')).toBeNull();
    expect(httpUrl(' https://a.com ')).toBe('https://a.com/');
  });
});
