/**
 * An article as a paper page: the HTML that Save as PDF prints, and names for exported files. Pure.
 *
 * There is no DOM on the native side, so the body is read tag by tag and written out again through
 * an allowlist (the same tags the web keeps in an EPUB). Nothing else gets through: no scripts,
 * styles, event handlers or remote addresses. Images are embedded, because the printer can neither
 * attach the session token nor wait for the network.
 */

const TAGS = new Set(
  (
    'p h1 h2 h3 h4 h5 h6 blockquote pre code em strong b i u s sub sup small mark del ins ' +
    'ul ol li dl dt dd table thead tbody tfoot tr th td caption figure figcaption br hr a span div'
  ).split(' '),
);
/** Left out together with everything inside them. */
const DROP = new Set(
  'script style noscript iframe frame object svg math canvas form button select textarea video audio template title'.split(' '),
);

const TAG = /<(\/?)([a-z][\w:-]*)((?:[^"'<>]|"[^"]*"|'[^']*')*)>/iy;
const ATTR = /([^\s=/"'<>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>]+)))?/g;

export function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

const unescapeHtml = (value: string) =>
  value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&amp;/g, '&');

type Attrs = Record<string, string>;
type Token = { kind: 'text'; text: string } | { kind: 'open'; tag: string; attrs: Attrs } | { kind: 'close'; tag: string };

function parseAttrs(source: string): Attrs {
  const attrs: Attrs = {};
  for (const m of source.matchAll(ATTR)) {
    const name = m[1].toLowerCase();
    if (!Object.hasOwn(attrs, name)) attrs[name] = unescapeHtml(m[2] ?? m[3] ?? m[4] ?? '');
  }
  return attrs;
}

/** The text and tags of `html` in order, without comments and the `DROP` elements. */
function* tokens(html: string): Generator<Token> {
  let at = 0;
  while (at < html.length) {
    const lt = html.indexOf('<', at);
    if (lt !== at) {
      yield { kind: 'text', text: html.slice(at, lt < 0 ? undefined : lt) };
      if (lt < 0) return;
      at = lt;
    }
    if (html.startsWith('<!', at)) {
      const mark = html.startsWith('<!--', at) ? '-->' : '>';
      const end = html.indexOf(mark, at);
      if (end < 0) return;
      at = end + mark.length;
      continue;
    }
    TAG.lastIndex = at;
    const m = TAG.exec(html);
    if (!m) {
      yield { kind: 'text', text: '&lt;' };
      at += 1;
      continue;
    }
    at = TAG.lastIndex;
    const tag = m[2].toLowerCase();
    if (m[1]) {
      yield { kind: 'close', tag };
    } else if (DROP.has(tag)) {
      const close = new RegExp(`</${tag}(?:\\s[^>]*)?>`, 'gi');
      close.lastIndex = at;
      if (!close.exec(html)) return;
      at = close.lastIndex;
    } else yield { kind: 'open', tag, attrs: parseAttrs(m[3]) };
  }
}

/** An image's full address: against the article, or the API for the paths of KAMI's own image proxy. */
function imageAddress(attrs: Attrs, articleUrl: string, apiUrl: string): string | null {
  const raw = (attrs.src || attrs['data-src'] || '').trim();
  if (!raw) return null;
  if (/^data:image\//i.test(raw)) return raw;
  if (raw.startsWith('/api/') && apiUrl) return `${apiUrl}${raw}`;
  return webAddress(raw, articleUrl);
}

function webAddress(raw: string, base: string): string | null {
  try {
    const { href } = new URL(raw, base);
    return /^https?:/i.test(href) ? href : null;
  } catch {
    return null;
  }
}

/** Every image to download before printing, in article order. */
export function printImageUrls(html: string, articleUrl: string, apiUrl: string): string[] {
  const urls = new Set<string>();
  for (const t of tokens(html)) {
    if (t.kind !== 'open' || t.tag !== 'img') continue;
    const url = imageAddress(t.attrs, articleUrl, apiUrl);
    if (url && !url.startsWith('data:')) urls.add(url);
  }
  return [...urls];
}

export type PrintSource = { articleUrl: string; apiUrl: string; /** Data URLs by image address. */ images: ReadonlyMap<string, string> };

/** The article body, safe to print. An image that couldn't be loaded leaves its description. */
export function printBody(html: string, { articleUrl, apiUrl, images }: PrintSource): string {
  let out = '';
  for (const t of tokens(html)) {
    if (t.kind === 'text') out += t.text;
    else if (t.kind === 'close') {
      if (TAGS.has(t.tag)) out += `</${t.tag}>`;
    } else if (t.tag === 'img') {
      const url = imageAddress(t.attrs, articleUrl, apiUrl);
      const data = url && (/^data:/i.test(url) ? url : images.get(url));
      const alt = (t.attrs.alt ?? '').trim();
      if (data) out += `<img src="${escapeHtml(data)}" alt="${escapeHtml(alt)}">`;
      else if (alt) out += `<em>[Image: ${escapeHtml(alt)}]</em>`;
    } else if (TAGS.has(t.tag)) {
      let attrs = '';
      if (t.tag === 'a') {
        const raw = t.attrs.href ?? '';
        const href = /^mailto:/i.test(raw) ? raw : raw && webAddress(raw, articleUrl);
        if (href) attrs = ` href="${escapeHtml(href)}"`;
      }
      if (t.tag === 'td' || t.tag === 'th') {
        for (const name of ['colspan', 'rowspan']) if (/^\d+$/.test(t.attrs[name] ?? '')) attrs += ` ${name}="${t.attrs[name]}"`;
      }
      out += `<${t.tag}${attrs}>`;
    }
  }
  return out;
}

export type PrintArticle = {
  title: string;
  author: string;
  siteName: string;
  url: string;
  canonicalUrl: string;
  readingMinutes: number;
  contentHtml: string;
};

/** Ink on white whatever the paper tone on screen, like the web's print styles. */
const STYLE = `
:root { color-scheme: light; }
* { box-sizing: border-box; }
body { margin: 0; background: #fff; color: #111; font: 12pt/1.55 Georgia, 'Noto Serif', serif; overflow-wrap: anywhere; }
a { color: inherit; }
h1, h2, h3, h4, h5, h6 { line-height: 1.25; margin: 1.4em 0 0.5em; break-after: avoid; }
p, li, blockquote { orphans: 2; widows: 2; }
header { margin-bottom: 20pt; padding-bottom: 12pt; border-bottom: 0.5pt solid #bbb; }
header h1 { margin: 4pt 0 8pt; font-size: 22pt; font-weight: 600; }
header p { margin: 0; font: 9pt/1.5 -apple-system, Roboto, sans-serif; }
img { display: block; max-width: 100%; max-height: 640px; margin: 12pt auto; break-inside: avoid; }
figure { margin: 12pt 0; break-inside: avoid; }
figcaption { font-size: 9.5pt; text-align: center; }
blockquote { margin: 12pt 0; padding-left: 12pt; border-left: 2pt solid #bbb; }
pre, code { font: 9.5pt/1.45 Menlo, 'Roboto Mono', monospace; }
pre { white-space: pre-wrap; padding: 8pt; border: 0.5pt solid #bbb; }
table { width: 100%; border-collapse: collapse; font-size: 10pt; }
th, td { padding: 4pt 6pt; border: 0.5pt solid #bbb; text-align: left; vertical-align: top; }
tr { break-inside: avoid; }
mark { background: none; color: inherit; }
`;

/** The whole page. `pageMargin` (points) is for Android; on iOS the printer takes its margins separately. */
export function printPage(article: PrintArticle, source: Pick<PrintSource, 'apiUrl' | 'images'>, pageMargin: number): string {
  const title = escapeHtml(article.title);
  const kicker = [article.siteName, article.readingMinutes ? `${article.readingMinutes} min read` : ''].filter(Boolean).join(' · ');
  const link = webAddress(article.canonicalUrl || article.url, article.url);
  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title>
<style>@page { margin: ${pageMargin}pt; }${STYLE}</style></head>
<body><header><p>${escapeHtml(kicker)}</p><h1>${title}</h1>${article.author ? `<p>${escapeHtml(article.author)}</p>` : ''}${
    link ? `<p><a href="${escapeHtml(link)}">${escapeHtml(link)}</a></p>` : ''
  }</header>
<main>${printBody(article.contentHtml, { ...source, articleUrl: article.url })}</main></body></html>`;
}

const utf8Length = (char: string) => {
  const code = char.codePointAt(0) ?? 0;
  return code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
};

/** File systems allow 255 bytes in a name; the web allows 100 characters, which can be more than that. */
const NAME_CHARS = 100;
const NAME_BYTES = 240;

/** A file name made from the title, cleaned the way the web names its EPUBs. */
export function exportFileName(title: string, extension: string): string {
  const clean = title
    .replace(/[\p{Cs}\uFFFE\uFFFF]/gu, '')
    .replace(/[\\/:*?"<>|\p{Cc}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    // A leading dot would hide the file.
    .replace(/^[\s.]+/, '');
  let name = '';
  let bytes = 0;
  for (const char of Array.from(clean).slice(0, NAME_CHARS)) {
    bytes += utf8Length(char);
    if (bytes > NAME_BYTES) break;
    name += char;
  }
  return `${name.trim() || 'article'}.${extension}`;
}
