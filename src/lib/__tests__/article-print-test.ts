import { exportFileName, printBody, printImageUrls, printPage } from '@/lib/article-print';

const articleUrl = 'https://blog.test/posts/one';
const apiUrl = 'https://kami.test';
const body = (html: string, images: Record<string, string> = {}) => printBody(html, { articleUrl, apiUrl, images: new Map(Object.entries(images)) });

describe('exportFileName', () => {
  it('cleans the title like the web', () => {
    expect(exportFileName('What: a/b "test"?', 'epub')).toBe('What a b test.epub');
    expect(exportFileName(' \n ', 'pdf')).toBe('article.pdf');
    expect(exportFileName('a'.repeat(150), 'epub')).toBe(`${'a'.repeat(100)}.epub`);
  });
  it('never makes a hidden file, a path or half a character', () => {
    expect(exportFileName('../../etc', 'pdf')).toBe('etc.pdf');
    expect(exportFileName('..', 'pdf')).toBe('article.pdf');
    expect(exportFileName('ok\ud83d', 'pdf')).toBe('ok.pdf');
  });
  it('fits the 255 bytes a file system allows', () => {
    for (const char of ['紙', '😀', 'é']) {
      const name = exportFileName(char.repeat(100), 'epub');
      expect(new TextEncoder().encode(name).length).toBeLessThanOrEqual(255);
      expect(name).toMatch(new RegExp(`^(${char})+\\.epub$`));
    }
  });
});

describe('printBody', () => {
  it('keeps text and formatting, without attributes', () => {
    expect(body('<h2 id="x" class="y">A &amp; B</h2><p style="color:red" onclick="x()">1 < 2<br/></p>')).toBe('<h2>A &amp; B</h2><p>1 &lt; 2<br></p>');
    expect(body('<table><tr><td colspan="2" rowspan="x">c</td></tr></table>')).toBe('<table><tr><td colspan="2">c</td></tr></table>');
  });
  it('drops scripts, styles, embeds and comments with their content', () => {
    expect(body('a<script>if (1 < 2) alert("</p>")</script>b<STYLE>p{}</STYLE >c<iframe src="https://x.test">d</iframe><!-- <p>e</p> -->f<!doctype html>g')).toBe('abcfg');
    expect(body('a<script>never closed')).toBe('a');
    expect(body('<svg onload="x()"><p>in</p></svg><custom-tag>kept</custom-tag><link rel=stylesheet href=//x.test>')).toBe('kept');
  });
  it('keeps only web and mail links, made absolute', () => {
    expect(body('<a href="/two?a=1&amp;b=2" target="_blank">x</a>')).toBe('<a href="https://blog.test/two?a=1&amp;b=2">x</a>');
    expect(body('<a href="mailto:a@b.test">x</a>')).toBe('<a href="mailto:a@b.test">x</a>');
    expect(body('<a href=" javascript:alert(1)">x</a><a href="java&#115;cript:alert(1)">y</a><a href="file:///etc/passwd">z</a>')).not.toMatch(/javascript:|file:/);
  });
  it('embeds loaded images and describes the rest', () => {
    const html = '<img src="/a.png" alt="A" onerror="x()"><img src="/api/img?u=1&amp;v=2"><img src="b.png" alt="B &quot;q&quot;"><img src="c.png">';
    expect(body(html, { 'https://blog.test/a.png': 'data:image/png;base64,AA', 'https://kami.test/api/img?u=1&v=2': 'data:image/png;base64,BB' })).toBe(
      '<img src="data:image/png;base64,AA" alt="A"><img src="data:image/png;base64,BB" alt=""><em>[Image: B &quot;q&quot;]</em>',
    );
  });
  it('cannot be broken out of by an image type or a quote in an attribute', () => {
    const out = body('<img src="/a.png" alt="&quot;&gt;&lt;script&gt;">', { 'https://blog.test/a.png': 'data:image/x"><script>;base64,AA' });
    expect(out).not.toContain('<script');
    expect(out.match(/</g)).toHaveLength(1);
  });
  it('reads broken markup in reasonable time', () => {
    const start = Date.now();
    for (const piece of ['<a ', '<!--', '<a "', "<a b='", '<form>', '<']) body(piece.repeat(50_000));
    expect(Date.now() - start).toBeLessThan(3000);
  });
});

it('lists the images to download once each, in order', () => {
  const html = '<img src="/b.png"><img data-src="https://cdn.test/a.png"><img src="/b.png"><img src="data:image/png;base64,AA"><img src="/api/img?u=x"><script><img src="/no.png"></script>';
  expect(printImageUrls(html, articleUrl, apiUrl)).toEqual(['https://blog.test/b.png', 'https://cdn.test/a.png', 'https://kami.test/api/img?u=x']);
});

it('prints the title, byline and source above the text, as ink on white', () => {
  const page = printPage(
    { title: 'Salt & <Light>', author: 'Ann', siteName: 'Example', url: articleUrl, canonicalUrl: 'https://blog.test/one?a=1&b=2', readingMinutes: 4, contentHtml: '<p>Hi</p>' },
    { apiUrl, images: new Map() },
    54,
  );
  expect(page).toContain('<title>Salt &amp; &lt;Light&gt;</title>');
  expect(page).toContain('<h1>Salt &amp; &lt;Light&gt;</h1><p>Ann</p>');
  expect(page).toContain('Example · 4 min read');
  expect(page).toContain('<a href="https://blog.test/one?a=1&amp;b=2">');
  expect(page).toContain('<main><p>Hi</p></main>');
  expect(page).toContain('@page { margin: 54pt; }');
  expect(page).toContain('background: #fff; color: #111;');
});
