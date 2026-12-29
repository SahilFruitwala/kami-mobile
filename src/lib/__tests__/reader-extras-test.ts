/** @jest-environment ./src/lib/testing/jsdom-env.js */
/** The reader's lead picture, going to a highlight, the Markdown copy and the clean-up comparison. */
import { compareCopies } from '@/lib/compare-copies';
import { TEXT_FIRST_OPENING } from '@/lib/image-text';
import { chooseImageView, setUpImageText, showText, type ImageViews } from '@/lib/image-text-switch';
import { highlightNode, paintHighlights, prepareArticle, prepareHero } from '@/lib/reader-html';
import { readingMarkdown } from '@/lib/reading-markdown';

const URL = 'https://a.test/post';
const API = 'https://kami.test';

describe('prepareHero', () => {
  const hero = (image: string | null, html: string, native = true) => {
    document.body.innerHTML = prepareHero(image, html, URL, API, native);
    return document.querySelector('img');
  };

  it('is left out when the text opens with an image, or there is none', () => {
    expect(hero('https://a.test/h.png', '<figure><img src="x.png"></figure><p>Text</p>')).toBeNull();
    expect(hero(null, '<p>Text</p>')).toBeNull();
    expect(hero('javascript:alert(1)', '<p>Text</p>')).toBeNull();
  });

  it("counts an image as opening the text within the web's first 1200 characters", () => {
    expect(hero('https://a.test/h.png', `${'x'.repeat(1196)}<img src="x.png">`)).toBeNull();
    expect(hero('https://a.test/h.png', `${'x'.repeat(1200)}<img src="x.png">`)).not.toBeNull();
  });

  it('loads the way body images do', () => {
    expect(hero('/h.png', '<p>Text</p>')?.dataset).toMatchObject({ kamiSrc: 'https://a.test/h.png', kamiDirect: '' });
    expect(hero('https://a.test/h.png', '<p>Text</p>', false)?.getAttribute('src')).toBe('https://a.test/h.png');
    // KAMI's proxy needs the session token, so it is never loaded by the page.
    const proxied = hero('/api/img?u=1', '<p>Text</p>', false)!;
    expect([proxied.dataset.kamiSrc, proxied.dataset.kamiDirect, proxied.getAttribute('src')]).toEqual([`${API}/api/img?u=1`, undefined, null]);
  });

  it('keeps an address from breaking out of the tag', () => {
    expect(hero('https://a.test/"onerror="x', '<p>Text</p>', false)?.hasAttribute('onerror')).toBe(false);
  });
});

describe('going to a highlight', () => {
  const plain = TEXT_FIRST_OPENING.replace(' data-image-text="first"', '');
  const open = (quote: string, views: ImageViews = new Map()) => {
    const { html } = prepareArticle(`<p>Before it.</p><figure><img src="https://a.test/1.png"></figure>${plain}<p>Picture words</p></blockquote>`, URL, API, true);
    document.body.innerHTML = html;
    const root = document.body.firstElementChild!;
    const paint = () => {
      paintHighlights(root, [{ id: 'h"1', text: quote, color: 'sumi' }]);
      setUpImageText(root, views);
    };
    paint();
    return { root, views, paint, block: root.querySelector('blockquote')! };
  };

  it('finds the mark, and says when the text is gone', () => {
    expect(highlightNode(open('Before').root, 'h"1')?.textContent).toBe('Before');
    expect(highlightNode(open('Not there').root, 'h"1')).toBeNull();
    expect(highlightNode(null, 'h"1')).toBeNull();
  });

  it('brings out image text the reader had put away, and it stays out', () => {
    const { root, views, paint, block } = open('Picture words');
    chooseImageView(root.querySelector('button[aria-label="Image"]')!, views);
    expect(block.hasAttribute('hidden')).toBe(true);
    showText(highlightNode(root, 'h"1')!, views);
    expect(block.hasAttribute('hidden')).toBe(false);
    paint();
    expect(block.hasAttribute('hidden')).toBe(false);
  });

  it('goes to the block when only its unseen heading is highlighted', () => {
    const { root, block } = open('Text in image');
    expect(highlightNode(root, 'h"1')).toBe(block);
  });
});

describe('readingMarkdown', () => {
  const base = { title: 'On Paper', author: 'A. Writer', siteName: 'The Site', url: 'https://a.test/?utm=1', canonicalUrl: 'https://a.test/', note: '', highlights: [] };

  it("is the web's format", () => {
    const highlights = [
      { id: '1', text: 'First.', note: '', color: 'sumi' as const, createdAt: 1 },
      { id: '2', text: 'Second.', note: 'Why?', color: 'bamboo' as const, createdAt: 2 },
    ];
    expect(readingMarkdown({ ...base, highlights, note: 'Read again' })).toBe(
      ['# On Paper', 'By A. Writer, The Site', '', '> First.', '> Second.', '> ', '> — marginalia: Why?', '', 'Notes: Read again', '', 'Source: https://a.test/'].join('\n'),
    );
  });

  it('leaves out what is missing', () => {
    expect(readingMarkdown({ ...base, author: '', siteName: '', canonicalUrl: '' })).toBe('# On Paper\n\n\n\nSource: https://a.test/?utm=1');
  });
});

describe('compareCopies', () => {
  const removed = (original: string, cleaned: string) => compareCopies(original, cleaned, URL).blocks.filter((b) => b.removed).map((b) => b.text);

  it('marks what the clean-up took out', () => {
    const original = '<div><h2>Title</h2><p>Body &amp; <em>soul</em>.</p><ul><li>Subscribe&nbsp;now</li><li>Share</li></ul><p>End<br>here</p></div>';
    expect(compareCopies(original, '<h2>Title</h2>\n<p>Body &amp; <em>soul</em>.</p>\n<p>End<br>here</p>', URL).blocks).toEqual([
      { text: 'Title', heading: true, removed: false },
      { text: 'Body & soul.', heading: false, removed: false },
      { text: 'Subscribe now', heading: false, removed: true },
      { text: 'Share', heading: false, removed: true },
      { text: 'End here', heading: false, removed: false },
    ]);
  });

  it('counts repeats, and ignores text only the cleaned copy has', () => {
    expect(removed('<p>Ad</p><p>Text</p><p>Ad</p>', '<p>Ad</p><blockquote><p>Read from an image</p></blockquote><p>Text</p>')).toEqual(['Ad']);
  });

  it('counts removed pictures, and never shows scripts', () => {
    const { blocks, pictures } = compareCopies('<script>bad()</script><p>Text</p><img src="/ad.png"><img src="/a.png">', '<p>Text</p><img src="/a.png">', URL);
    expect([blocks.length, pictures]).toEqual([1, 1]);
  });
});
