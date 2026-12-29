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
  it('drops repeats, but not links that differ only in case', () => {
    expect(linksIn('https://example.com/watch?v=abC\nhttps://example.com/watch?v=aBc, https://EXAMPLE.com/watch?v=abC')).toEqual([
      'https://example.com/watch?v=abC',
      'https://example.com/watch?v=aBc',
    ]);
  });
  it('splits on commas between links, also without https', () => {
    expect(linksIn('https://a.com/1,https://b.com/2; www.c.com/3 d.com, e.com,f.com')).toEqual([
      'https://a.com/1', 'https://b.com/2', 'https://www.c.com/3', 'https://d.com/', 'https://e.com/', 'https://f.com/',
    ]);
  });
  it('drops list marks and punctuation around a link, but keeps what belongs to it', () => {
    expect(linksIn('- https://a.com/1.\n2. (https://b.com/2)\n• 9to5mac.com\n[x](https://c.com/3)')).toEqual([
      'https://a.com/1', 'https://b.com/2', 'https://9to5mac.com/', 'https://c.com/3',
    ]);
    expect(linksIn('https://en.wikipedia.org/wiki/Tea_(drink) https://d.com/a,b')).toEqual(['https://en.wikipedia.org/wiki/Tea_(drink)', 'https://d.com/a,b']);
  });
  it('ignores words and email addresses', () => {
    expect(linksIn('Hello, me@site.com e.g. this 3.5')).toEqual([]);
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
