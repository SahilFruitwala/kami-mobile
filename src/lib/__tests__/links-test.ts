import { findUrl, linksIn, normalizeTag, normalizeUrl } from '@/lib/links';

describe('normalizeUrl', () => {
  it('adds https to bare domains', () => {
    expect(normalizeUrl('example.com/post')).toBe('https://example.com/post');
  });
  it('keeps explicit http(s) links', () => {
    expect(normalizeUrl('  http://example.com/a?b=1 ')).toBe('http://example.com/a?b=1');
  });
  it('rejects text, spaces and hosts without a dot', () => {
    expect(normalizeUrl('hello world')).toBeNull();
    expect(normalizeUrl('localhost')).toBeNull();
    expect(normalizeUrl('')).toBeNull();
  });
});

describe('linksIn', () => {
  it('finds every distinct link in pasted text', () => {
    const text = 'Read https://a.com/1 and https://b.org/2\nhttps://a.com/1 again';
    expect(linksIn(text)).toEqual(['https://a.com/1', 'https://b.org/2']);
  });
  it('accepts one bare domain per line', () => {
    expect(linksIn('a.com\nb.com')).toEqual(['https://a.com/', 'https://b.com/']);
  });
});

describe('findUrl', () => {
  it('pulls the first link out of shared text', () => {
    expect(findUrl('Look at this https://example.com/x — great')).toBe('https://example.com/x');
  });
  it('handles empty input', () => {
    expect(findUrl(null)).toBeNull();
    expect(findUrl('no link here')).toBeNull();
  });
});

describe('normalizeTag', () => {
  it('trims, collapses whitespace and caps at 28 chars', () => {
    expect(normalizeTag('  long   reads ')).toBe('long reads');
    expect(normalizeTag('x'.repeat(40))).toHaveLength(28);
  });
});
