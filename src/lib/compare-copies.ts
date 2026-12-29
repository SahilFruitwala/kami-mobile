import { printBody, printImageUrls } from '@/lib/article-print';

/** What a clean-up took out of an article, worked out from the two copies. Pure; there is no DOM on the native side. */

export type CopyBlock = { text: string; heading: boolean; removed: boolean };

const BREAKS = /^(?:p|h[1-6]|blockquote|pre|ul|ol|li|dl|dt|dd|table|tr|caption|figure|figcaption|hr|div)$/;
const PIECE = /<(\/?)([a-z][a-z0-9]*)[^>]*>|[^<]+/gi;
const ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', mdash: '—', ndash: '–',
  lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', copy: '©', bull: '•', middot: '·',
};

const decode = (text: string) =>
  text.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (whole, hex?: string, dec?: string, name?: string) => {
    if (name) return ENTITIES[name] ?? whole;
    const code = hex ? parseInt(hex, 16) : Number(dec);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });

/** The paragraphs, headings and list items of an article, as plain text. */
function textBlocks(html: string, articleUrl: string): { text: string; heading: boolean }[] {
  const blocks: { text: string; heading: boolean }[] = [];
  let run = '';
  const flush = (heading: boolean) => {
    const text = decode(run).replace(/\s+/g, ' ').trim();
    if (text) blocks.push({ text, heading });
    run = '';
  };
  // `printBody` leaves only known tags, with every stray `<` and `>` in an attribute escaped.
  for (const [piece, close, tag] of printBody(html, { articleUrl, apiUrl: '', images: new Map() }).matchAll(PIECE)) {
    if (!tag) run += piece;
    else if (BREAKS.test(tag)) flush(close === '/' && /^h\d$/.test(tag));
    else if (tag === 'br' || tag === 'td' || tag === 'th') run += ' ';
  }
  flush(false);
  return blocks;
}

/**
 * The original copy, with the blocks that are not in the cleaned one marked, and how many pictures went.
 * Text only the cleaned copy has (read from its images since) is ignored.
 */
export function compareCopies(originalHtml: string, cleanedHtml: string, articleUrl: string): { blocks: CopyBlock[]; pictures: number } {
  const kept = new Map<string, number>();
  for (const { text } of textBlocks(cleanedHtml, articleUrl)) kept.set(text, (kept.get(text) ?? 0) + 1);
  const blocks = textBlocks(originalHtml, articleUrl).map((block) => {
    const left = kept.get(block.text) ?? 0;
    if (left) kept.set(block.text, left - 1);
    return { ...block, removed: !left };
  });
  const pictures = new Set(printImageUrls(cleanedHtml, articleUrl, ''));
  return { blocks, pictures: printImageUrls(originalHtml, articleUrl, '').filter((url) => !pictures.has(url)).length };
}
