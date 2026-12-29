import type { LibraryItem } from '@/lib/api/types';
import { findDuplicateGroups, parseLibraryJson, parseOPML, toLibraryJson, toOPML, toVaultCsv } from '@/lib/library-file';

const article = (over: Partial<LibraryItem> = {}): LibraryItem => ({
  id: 'a', url: 'https://a.test', canonicalUrl: 'https://a.test', title: 'A', author: '', siteName: '', source: 'blog', wordCount: 0,
  readingMinutes: 1, excerpt: '', contentHtml: '', heroImage: null, published: null, savedAt: 1, archived: false, tags: [], folderId: null,
  highlights: [], favorited: false, note: '', ...over,
});

describe('library JSON', () => {
  it("carries collections there and back, leaving out articles it doesn't have", () => {
    const text = toLibraryJson([article()], [{ id: 'f', name: 'F' }], [{ id: 'c', name: 'C', isUpNext: true, articleIds: ['a', 'ghost'] }]);
    expect(JSON.parse(text)).toMatchObject({ app: 'kami', version: 1 });
    expect(parseLibraryJson(text)).toEqual({
      library: [article()],
      folders: [{ id: 'f', name: 'F' }],
      collections: [{ name: 'C', isUpNext: true, articleIds: ['a'] }],
    });
  });

  it('reads files from before there were collections, and skips broken ones', () => {
    expect(parseLibraryJson(JSON.stringify({ library: [article()] })).collections).toEqual([]);
    const odd = { library: [article(), null, { title: 'no address' }], collections: [null, 3, { name: 1 }, { name: 'x' }] };
    expect(parseLibraryJson(JSON.stringify(odd))).toMatchObject({ library: [{ id: 'a' }], collections: [] });
  });

  it('refuses other JSON', () => {
    expect(() => parseLibraryJson('{"a":1}')).toThrow('not a Kami library export');
    expect(() => parseLibraryJson('null')).toThrow('not a Kami library export');
  });
});

describe('OPML', () => {
  it('escapes on the way out and reads back the same links', () => {
    const row = article({ title: 'Q & A <"x">', url: 'https://a.test/?a=1&b=2', canonicalUrl: '' });
    const xml = toOPML([row]);
    expect(xml).toContain('text="Q &amp; A &lt;&quot;x&quot;&gt;"');
    expect(xml).toContain('htmlUrl="https://a.test/?a=1&amp;b=2"');
    expect(parseOPML(xml)).toEqual([{ title: row.title, url: row.url }]);
  });

  it('takes leaf outlines only, whatever the quotes, comments and entities', () => {
    const xml = `<?xml version="1.0"?><!DOCTYPE opml>
      <opml><head><title>It's "mine"</title></head><body>
        <!-- <outline xmlUrl="https://no.test"/> it's -->
        <outline text="Tech" xmlUrl="https://parent.test">
          <outline text='Caf&#233; &#x2713; a > b' xmlUrl='https://one.test/feed'/>
          <outline title="T" text="t" type="link" url="https://two.test"></outline>
        </outline>
        <outline text="Site only" htmlUrl="HTTPS://three.test" />
        <outline text="Bad" xmlUrl="javascript:alert(1)"/>
        <outline xmlUrl="https://four.test"/>
      </body></opml>`;
    expect(parseOPML(xml)).toEqual([
      { title: 'Café ✓ a > b', url: 'https://one.test/feed' },
      { title: 'T', url: 'https://two.test' },
      { title: 'Site only', url: 'HTTPS://three.test' },
      { title: 'https://four.test', url: 'https://four.test' },
    ]);
  });

  it.each(['', 'plain text', '<opml><body></opml>', '<opml><outline text="x', '<a/><b/>'])('refuses broken XML: %s', (xml) => {
    expect(() => parseOPML(xml)).toThrow('Could not parse that OPML file.');
  });
});

describe('vault CSV', () => {
  it('writes a row per highlight, quoting every cell as the web does', () => {
    const h = { id: 'h', text: 'say "hi",\nthen', note: '=1+1', createdAt: 0, color: 'sumi' as const };
    expect(toVaultCsv([article({ siteName: 'Site', tags: ['x', 'y'], highlights: [h] }), article()])).toBe(
      'created_at,title,author,url,tags,passage,note\n"1970-01-01T00:00:00.000Z","A","Site","https://a.test","x; y","say ""hi"",\nthen","=1+1"\n',
    );
  });
});

describe('findDuplicateGroups', () => {
  const ids = (urls: string[]) => findDuplicateGroups(urls.map((url, i) => ({ id: i, url, title: 'Same title' }))).map((g) => g.map((r) => r.id));

  it('ignores www, host case, trailing slashes, query and hash', () => {
    expect(ids(['https://www.A.test/p/', 'http://a.test/p?utm=1', 'https://a.test/p#x', 'https://a.test/P', 'https://b.test/p'])).toEqual([[0, 1, 2]]);
  });
  it('falls back to the title only when there is no address', () => {
    expect(ids(['', '', 'https://a.test'])).toEqual([[0, 1]]);
  });
});
