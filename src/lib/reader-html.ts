/**
 * DOM helpers for the reader (run inside the reader's DOM component, never in the native runtime).
 *
 * - `prepareArticle` sanitises the stored article HTML, resolves image/link URLs and tags readable
 *   blocks (`data-b`) for read-aloud and headings (`data-toc`) for the contents list.
 * - `paintHighlights` wraps each saved quote in `<mark data-hid>` — the same first,
 *   whitespace-tolerant match as the web's `highlight-html.ts`, so highlights land identically.
 * - `selectionQuote` turns a text selection into the quote we store, widened to whole words.
 */

import { markImageText } from './image-text';
import { IMAGE_TEXT, PAIRED_HEADING } from './image-text-switch';
import { TOC_HEADINGS, tocEntries, tocId, type TocEntry } from './reader-toc';

const DROP = 'script, style, link, meta, iframe, frame, object, embed, form, input, button, select, textarea, noscript, template, svg, canvas, video, audio';
const BLOCKS = 'p, li, h1, h2, h3, h4, h5, h6, blockquote, pre, figcaption, dt, dd, td, th';

export type PreparedArticle = {
  html: string;
  /** Plain text of each `data-b` block, in document order (for read-aloud). */
  blocks: string[];
  /** Contents list; each entry's heading carries its id as `data-toc`. */
  headings: TocEntry[];
};

const absolute = (value: string, base: string) => {
  try {
    return new URL(value, base).href;
  } catch {
    return null;
  }
};

/** Point an image at its address, or leave it to the native side to load. False when the address is unusable. */
function setImageSource(img: Element, raw: string, articleUrl: string, apiOrigin: string, nativeImages: boolean): boolean {
  // The app's own image proxy needs the session token, which only the native side can attach.
  if (raw.startsWith('/api/') || (apiOrigin && raw.startsWith(`${apiOrigin}/api/`))) {
    img.setAttribute('data-kami-src', raw.startsWith('/') ? `${apiOrigin}${raw}` : raw);
    return true;
  }
  const src = raw && absolute(raw, articleUrl);
  if (src && nativeImages && /^https?:/i.test(src)) {
    // If the device can't fetch it (too large, not an image…), the page may still load it directly.
    img.setAttribute('data-kami-src', src);
    img.setAttribute('data-kami-direct', '');
  } else if (src && /^(https?:|data:image\/)/i.test(src)) img.setAttribute('src', src);
  else return false;
  return true;
}

/**
 * The picture above the article, or '' when there is none or the text already opens with an image.
 * Same rule as the web's `reader-view.tsx` (`hasLeadImage`); keep in sync.
 */
export function prepareHero(heroImage: string | null, html: string, articleUrl: string, apiOrigin: string, nativeImages = false): string {
  if (!heroImage || /<img\b/i.test(html.slice(0, 1200))) return '';
  const img = new DOMParser().parseFromString('<img alt="" decoding="async">', 'text/html').querySelector('img')!;
  return setImageSource(img, heroImage, articleUrl, apiOrigin, nativeImages) ? img.outerHTML : '';
}

/**
 * `nativeImages`: hand every remote image to the native side (`data-kami-src`), which serves it from
 * the on-device image store — so pictures show offline. Otherwise only KAMI proxy images go native.
 */
export function prepareArticle(html: string, articleUrl: string, apiOrigin: string, nativeImages = false): PreparedArticle {
  const doc = new DOMParser().parseFromString(`<div id="kami-root">${markImageText(html)}</div>`, 'text/html');
  const root = doc.getElementById('kami-root');
  if (!root) return { html: '', blocks: [], headings: [] };

  root.querySelectorAll(DROP).forEach((el) => el.remove());
  root.querySelectorAll('*').forEach((el) => {
    for (const attr of [...el.attributes]) {
      const name = attr.name.toLowerCase();
      if (name.startsWith('on') || name === 'style' || name === 'srcset' || name === 'sizes' || name === 'target') el.removeAttribute(attr.name);
    }
  });

  root.querySelectorAll('a[href]').forEach((a) => {
    const href = absolute(a.getAttribute('href') ?? '', articleUrl);
    if (href && /^https?:/i.test(href)) a.setAttribute('href', href);
    else a.removeAttribute('href');
  });

  root.querySelectorAll('img').forEach((img) => {
    const raw = img.getAttribute('src') || img.getAttribute('data-src') || '';
    img.removeAttribute('src');
    img.removeAttribute('width');
    img.removeAttribute('height');
    img.setAttribute('loading', 'lazy');
    img.setAttribute('decoding', 'async');
    if (!setImageSource(img, raw, articleUrl, apiOrigin, nativeImages)) img.remove();
  });

  const blocks: string[] = [];
  const candidates = [...root.querySelectorAll(BLOCKS)].filter((el) => !el.querySelector(BLOCKS));
  for (const el of candidates) {
    const text = (el.textContent ?? '').replace(/\s+/g, ' ').trim();
    if (!text) continue;
    el.setAttribute('data-b', String(blocks.length));
    blocks.push(text);
  }
  // Plain-text bodies with no block markup still get read aloud, also when images in them were read.
  if (!candidates.some((el) => el.hasAttribute('data-b') && !el.closest(IMAGE_TEXT))) {
    const text = (root.textContent ?? '').replace(/\s+/g, ' ').trim();
    if (text.replace(/\s/g, '') !== blocks.join('').replace(/\s/g, '')) {
      candidates.forEach((el) => el.removeAttribute('data-b'));
      blocks.length = 0;
      root.setAttribute('data-b', '0');
      blocks.push(text);
    }
  }

  const headings = [...root.querySelectorAll(TOC_HEADINGS)];
  headings.forEach((el, i) => el.setAttribute('data-toc', tocId(i)));

  return { html: root.outerHTML, blocks, headings: tocEntries(headings) };
}

/* ---------- highlights ---------- */

export type PaintableHighlight = { id: string; text: string; color: string };

/**
 * A value-equality key for a highlight list. Both sides of the DOM bridge use it: props arrive as
 * fresh objects on every render, so identity can't tell whether anything needs re-painting.
 */
export const highlightsKey = (highlights: readonly PaintableHighlight[]) => JSON.stringify(highlights.map((h) => [h.id, h.text, h.color]));

export const fromHighlightsKey = (key: string): PaintableHighlight[] =>
  (JSON.parse(key) as string[][]).map(([id, text, color]) => ({ id, text, color }));

const escapeRegExp = (v: string) => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Text to leave out when a quote isn't found as is: it ran across an image whose text was hidden, or not read yet. */
const PASSES = ['', `${IMAGE_TEXT} > p:first-child`, IMAGE_TEXT];

function textNodes(root: Element, without: string): Text[] {
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    if (!node.data.length || node.parentElement?.closest('mark[data-hid]')) continue;
    if (without && node.parentElement?.closest(without)) continue;
    nodes.push(node);
  }
  return nodes;
}

function wrapQuote(root: Element, quote: string, id: string, color: string, without: string): boolean {
  const nodes = textNodes(root, without);
  if (!nodes.length) return false;

  let concat = '';
  const index: { node: Text; offset: number }[] = [];
  for (const node of nodes) {
    for (let i = 0; i < node.data.length; i++) {
      concat += node.data[i];
      index.push({ node, offset: i });
    }
  }

  const words = quote.trim().split(/\s+/).filter(Boolean).map(escapeRegExp);
  if (!words.length) return false;
  const match = new RegExp(words.join('\\s+')).exec(concat);
  if (!match) return false;

  const slices: { node: Text; from: number; to: number }[] = [];
  let current: { node: Text; from: number; to: number } | null = null;
  for (let i = match.index; i < match.index + match[0].length; i++) {
    const point = index[i];
    if (!current || current.node !== point.node) {
      current = { node: point.node, from: point.offset, to: point.offset + 1 };
      slices.push(current);
    } else current.to = point.offset + 1;
  }

  const doc = root.ownerDocument;
  for (let i = slices.length - 1; i >= 0; i--) {
    const { node, from, to } = slices[i];
    const mid = node.data.slice(from, to);
    // Whitespace-only runs between block elements would leave empty-looking marks.
    if (!mid.trim() && slices.length > 1) continue;
    const parent = node.parentNode;
    if (!parent) continue;
    const mark = doc.createElement('mark');
    mark.setAttribute('data-hid', id);
    mark.setAttribute('data-color', color);
    mark.textContent = mid;
    const frag = doc.createDocumentFragment();
    if (from > 0) frag.appendChild(doc.createTextNode(node.data.slice(0, from)));
    frag.appendChild(mark);
    if (to < node.data.length) frag.appendChild(doc.createTextNode(node.data.slice(to)));
    parent.replaceChild(frag, node);
  }
  return slices.length > 0;
}

/** Remove every highlight mark, leaving the text exactly as it was. */
export function clearHighlights(root: Element) {
  const parents = new Set<Node>();
  root.querySelectorAll('mark[data-hid]').forEach((mark) => {
    const parent = mark.parentNode;
    if (!parent) return;
    while (mark.firstChild) parent.insertBefore(mark.firstChild, mark);
    parent.removeChild(mark);
    parents.add(parent);
  });
  parents.forEach((p) => p.normalize());
}

/** Re-paint highlights in place (longest quotes first, so a short quote can't steal a long one's match). */
export function paintHighlights(root: Element, highlights: PaintableHighlight[]) {
  clearHighlights(root);
  const sorted = [...highlights].sort((a, b) => b.text.length - a.text.length);
  const passes = root.querySelector(IMAGE_TEXT) ? PASSES : [''];
  for (const h of sorted) if (h.text.trim()) passes.some((without) => wrapQuote(root, h.text, h.id, h.color, without));
}

/** Where a highlight starts on the page: its first visible mark. Null when its text isn't in the article. */
export function highlightNode(root: Element | null, id: string): Element | null {
  const marks = [...(root?.querySelectorAll('mark[data-hid]') ?? [])].filter((m) => m.getAttribute('data-hid') === id);
  // The "Text in image" heading beside a switch is never shown.
  return marks.find((m) => !m.closest(PAIRED_HEADING)) ?? marks[0]?.closest(IMAGE_TEXT) ?? null;
}

/* ---------- selection ---------- */

const WORD = /[\p{L}\p{N}_'’-]/u;
const isWord = (c: string | undefined) => !!c && WORD.test(c);

/** `Range.toString()` without text the page is hiding (an image's text while the image shows). */
function visibleText(range: Range): string {
  const root = range.commonAncestorContainer;
  if (!(root instanceof Element) || !root.querySelector(`${IMAGE_TEXT}[hidden], ${PAIRED_HEADING}`)) return range.toString();
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let text = '';
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    if (!range.intersectsNode(node) || node.parentElement?.closest(`${IMAGE_TEXT}[hidden], ${PAIRED_HEADING}`)) continue;
    const from = node === range.startContainer ? range.startOffset : 0;
    text += node.data.slice(from, node === range.endContainer ? range.endOffset : undefined);
  }
  return text;
}

/**
 * The text a selection covers, widened so it never starts or ends mid-word (dragging a handle a
 * letter short still saves the whole word). Joins text nodes the way highlights
 * are matched, so a saved quote always finds its way back.
 */
export function selectionQuote(range: Range): string {
  const r = range.cloneRange();
  if (r.startContainer.nodeType === Node.TEXT_NODE) {
    const d = (r.startContainer as Text).data;
    let o = r.startOffset;
    while (o > 0 && isWord(d[o - 1]) && isWord(d[o])) o--;
    r.setStart(r.startContainer, o);
  }
  if (r.endContainer.nodeType === Node.TEXT_NODE) {
    const d = (r.endContainer as Text).data;
    let o = r.endOffset;
    while (o < d.length && isWord(d[o]) && isWord(d[o - 1])) o++;
    r.setEnd(r.endContainer, o);
  }
  return visibleText(r).replace(/\s+/g, ' ').trim();
}
