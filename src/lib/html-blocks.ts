import { parseDocument } from 'htmlparser2';

/** A renderable unit of an article. Inline formatting is flattened to plain text. */
export type Block =
  | { type: 'heading'; level: number; text: string }
  | { type: 'p'; text: string }
  | { type: 'quote'; text: string }
  | { type: 'li'; text: string; marker: string }
  | { type: 'code'; text: string }
  | { type: 'image'; src: string; alt: string }
  | { type: 'hr' };

const SKIP = new Set(['script', 'style', 'noscript', 'svg', 'iframe', 'form', 'button', 'nav', 'template', 'head']);
const INLINE = new Set(['a', 'span', 'em', 'strong', 'b', 'i', 'u', 's', 'del', 'ins', 'mark', 'small', 'sup', 'sub', 'abbr', 'cite', 'time', 'code', 'kbd', 'q', 'font', 'label', 'bdi', 'bdo', 'data', 'dfn', 'var', 'wbr']);

/** Minimal view of htmlparser2's DOM nodes (domhandler isn't a direct dependency). */
type ChildNode = { type: string; data?: string; name?: string; attribs?: Record<string, string>; children?: ChildNode[] };
type Element = ChildNode & { name: string; attribs: Record<string, string>; children: ChildNode[] };

type Ctx = { quote: boolean; list: { ordered: boolean; n: number } | null };

const isEl = (n: ChildNode): n is Element => n.type === 'tag' || n.type === 'script' || n.type === 'style';

/** Plain text of a subtree (inline flattening). */
function textOf(nodes: ChildNode[], pre = false): string {
  let out = '';
  for (const n of nodes) {
    if (n.type === 'text') out += n.data ?? '';
    else if (isEl(n)) {
      if (SKIP.has(n.name)) continue;
      if (n.name === 'br') out += '\n';
      else out += textOf(n.children, pre);
    }
  }
  return out;
}

const clean = (s: string) => s.replace(/[\s ]+/g, ' ').trim();

/** Convert sanitized article HTML into a flat list of blocks. */
export function htmlToBlocks(html: string): Block[] {
  const doc = parseDocument(html ?? '') as unknown as { children: ChildNode[] };
  const out: Block[] = [];

  function walk(nodes: ChildNode[], ctx: Ctx) {
    let buf = '';
    const flush = () => {
      const text = clean(buf);
      buf = '';
      if (text) out.push({ type: ctx.quote ? 'quote' : 'p', text });
    };

    for (const n of nodes) {
      if (n.type === 'text') {
        buf += n.data ?? '';
        continue;
      }
      if (!isEl(n) || SKIP.has(n.name)) continue;
      const tag = n.name;

      if (tag === 'br') buf += '\n';
      else if (tag === 'img') {
        flush();
        const src = n.attribs.src || n.attribs['data-src'];
        if (src) out.push({ type: 'image', src, alt: n.attribs.alt ?? '' });
      } else if (INLINE.has(tag)) {
        buf += textOf(n.children);
      } else if (/^h[1-6]$/.test(tag)) {
        flush();
        const text = clean(textOf(n.children));
        if (text) out.push({ type: 'heading', level: Number(tag[1]), text });
      } else if (tag === 'p') {
        flush();
        const hasImg = n.children.some((c) => isEl(c) && c.name === 'img');
        if (hasImg) walk(n.children, ctx);
        else {
          const text = clean(textOf(n.children));
          if (text) out.push({ type: ctx.quote ? 'quote' : 'p', text });
        }
      } else if (tag === 'pre') {
        flush();
        const text = textOf(n.children, true).replace(/\s+$/, '');
        if (text.trim()) out.push({ type: 'code', text });
      } else if (tag === 'hr') {
        flush();
        out.push({ type: 'hr' });
      } else if (tag === 'blockquote') {
        flush();
        walk(n.children, { ...ctx, quote: true });
      } else if (tag === 'ul' || tag === 'ol') {
        flush();
        walk(n.children, { ...ctx, list: { ordered: tag === 'ol', n: 0 } });
      } else if (tag === 'li') {
        flush();
        const list = ctx.list ?? { ordered: false, n: 0 };
        list.n += 1;
        const nested = n.children.some((c) => isEl(c) && (c.name === 'ul' || c.name === 'ol'));
        const own = nested ? n.children.filter((c) => !(isEl(c) && (c.name === 'ul' || c.name === 'ol'))) : n.children;
        const text = clean(textOf(own));
        if (text) out.push({ type: 'li', text, marker: list.ordered ? `${list.n}.` : '•' });
        if (nested) walk(n.children.filter((c) => isEl(c) && (c.name === 'ul' || c.name === 'ol')), ctx);
      } else {
        // div, section, article, figure, table cells… — structural, recurse.
        flush();
        walk(n.children, ctx);
      }
    }
    flush();
  }

  walk(doc.children, { quote: false, list: null });
  return out;
}

/** Text a block contributes to highlight anchoring / TTS (images and rules have none). */
export function blockText(b: Block): string {
  return 'text' in b ? b.text : '';
}
