import type { Folder, Highlight, LibraryItem } from '@/lib/api/types';

/**
 * Library export files (JSON, OPML, Vault CSV), reading them back, and duplicate detection.
 * Ported from the web's `src/lib/export.ts` — keep in sync. `parseOPML` differs only in how it reads
 * XML: there is no DOMParser in React Native.
 */

export function toLibraryJson(library: LibraryItem[], folders: Folder[], collections: unknown[] = []): string {
  return JSON.stringify({ app: 'kami', version: 1, exportedAt: new Date().toISOString(), library, folders, collections }, null, 2);
}

function escapeXml(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

export function toOPML(library: Pick<LibraryItem, 'title' | 'url' | 'canonicalUrl'>[]): string {
  const outlines = library
    .map(
      (row) =>
        `    <outline type="rss" text="${escapeXml(row.title)}" title="${escapeXml(row.title)}" xmlUrl="${escapeXml(row.url)}" htmlUrl="${escapeXml(row.canonicalUrl || row.url)}"/>`,
    )
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<opml version="2.0">\n  <head>\n    <title>Kami Library Export</title>\n    <dateCreated>${new Date().toUTCString()}</dateCreated>\n  </head>\n  <body>\n${outlines}\n  </body>\n</opml>\n`;
}

/* ---------- reading OPML ---------- */

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

function unescapeXml(value: string): string {
  return value.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (whole, hex?: string, dec?: string, name?: string) => {
    if (name) return ENTITIES[name] ?? whole;
    const code = hex ? parseInt(hex, 16) : Number(dec);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });
}

type XmlTag = { name: string; attrs: Record<string, string>; leaf: boolean };

const badOpml = () => new Error('Could not parse that OPML file.');

/** Index of the `>` that ends the tag opened at `from`, skipping quoted attribute values. */
function tagEnd(text: string, from: number): number {
  let quote = '';
  for (let i = from; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === quote) quote = '';
    } else if (c === '"' || c === "'") quote = c;
    else if (c === '>') return i;
  }
  throw badOpml();
}

/** Every `<outline>` in document order, each marked with whether it holds other outlines. */
function readOutlines(text: string): XmlTag[] {
  const outlines: XmlTag[] = [];
  const open: XmlTag[] = [];
  let sawRoot = false;
  let at = text.indexOf('<');
  const skipPast = (end: string, from: number) => {
    const i = text.indexOf(end, from);
    if (i === -1) throw badOpml();
    return i + end.length;
  };
  while (at !== -1) {
    let next: number;
    if (text.startsWith('<!--', at)) next = skipPast('-->', at + 4);
    else if (text.startsWith('<![CDATA[', at)) next = skipPast(']]>', at + 9);
    else if (text.startsWith('<?', at)) next = skipPast('?>', at + 2);
    else if (text.startsWith('<!', at)) next = tagEnd(text, at) + 1;
    else {
      const end = tagEnd(text, at);
      next = end + 1;
      if (text[at + 1] === '/') {
        if (open.pop()?.name !== text.slice(at + 2, end).trim()) throw badOpml();
      } else {
        const selfClosing = text[end - 1] === '/';
        const body = text.slice(at + 1, selfClosing ? end - 1 : end);
        const name = /^[^\s/>]+/.exec(body)?.[0];
        if (!name || (!open.length && sawRoot)) throw badOpml();
        sawRoot = true;
        const tag: XmlTag = { name, attrs: {}, leaf: true };
        if (name === 'outline') {
          for (const m of body.slice(name.length).matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
            tag.attrs[m[1]] = unescapeXml((m[2] ?? m[3] ?? '').replace(/[\t\r\n]/g, ' '));
          }
          for (const parent of open) parent.leaf = false;
          outlines.push(tag);
        }
        if (!selfClosing) open.push(tag);
      }
    }
    at = text.indexOf('<', next);
  }
  if (!sawRoot || open.length) throw badOpml();
  return outlines;
}

export type ImportedLink = { title: string; url: string };

export function parseOPML(text: string): ImportedLink[] {
  const out: ImportedLink[] = [];
  for (const { attrs, leaf } of readOutlines(text)) {
    // Only leaf outlines carry feeds; parents are categories.
    if (!leaf) continue;
    const url = attrs.xmlUrl || attrs.url || attrs.htmlUrl || '';
    if (!/^https?:\/\//i.test(url)) continue;
    out.push({ title: attrs.title || attrs.text || url, url });
  }
  return out;
}

/* ---------- reading library JSON ---------- */

/** A collection from an export file. Its id is the exporter's, so it isn't kept. */
export type ImportedCollection = { name: string; isUpNext: boolean; articleIds: string[] };

type ImportedLibrary = { library: LibraryItem[]; folders: Folder[]; collections: ImportedCollection[] };

export function parseLibraryJson(text: string): ImportedLibrary {
  const parsed = JSON.parse(text) as { library?: unknown; folders?: unknown; collections?: unknown } | null;
  if (!parsed || !Array.isArray(parsed.library)) throw new Error('That JSON is not a Kami library export.');
  const library = (parsed.library as Partial<LibraryItem>[]).filter(
    (row): row is LibraryItem => Boolean(row) && typeof (row.url || row.id) === 'string' && typeof row.title === 'string',
  );
  const folders = Array.isArray(parsed.folders) ? (parsed.folders as Folder[]).filter((f) => f && typeof f.id === 'string') : [];
  // Only articles that are in the file: nothing else is known to exist.
  const known = new Set(library.map((row) => row.id));
  const collections = (Array.isArray(parsed.collections) ? parsed.collections : []).flatMap((row: Partial<ImportedCollection> | null) => {
    if (!row || typeof row.name !== 'string' || !Array.isArray(row.articleIds)) return [];
    return [{ name: row.name, isUpNext: row.isUpNext === true, articleIds: row.articleIds.filter((id) => known.has(id)) }];
  });
  return { library, folders, collections };
}

/* ---------- Vault CSV ---------- */

const CSV_CELL = (v: string | number) => `"${String(v ?? '').replaceAll('"', '""')}"`;

export function toVaultCsv(library: Pick<LibraryItem, 'title' | 'author' | 'siteName' | 'url' | 'tags' | 'highlights'>[]): string {
  const rows = library.flatMap((item) =>
    (item.highlights ?? []).map((h: Highlight) =>
      [new Date(h.createdAt).toISOString(), item.title, item.author || item.siteName || '', item.url, (item.tags ?? []).join('; '), h.text, h.note]
        .map(CSV_CELL)
        .join(','),
    ),
  );
  return `created_at,title,author,url,tags,passage,note\n${rows.join('\n')}\n`;
}

/* ---------- duplicates ---------- */

/** Canonical URL key for duplicate detection: lowercase host, no www, no trailing slash, no query/hash. */
function normalizeUrlKey(url: string): string {
  try {
    const u = new URL(url.trim());
    const host = u.hostname.toLowerCase().replace(/^www\./, '');
    const path = u.pathname.replace(/\/+$/, '') || '/';
    return `${host}${path === '/' ? '' : path}`;
  } catch {
    return url.trim().toLowerCase().replace(/#.*$/, '').replace(/\/+$/, '');
  }
}

export function findDuplicateGroups<T extends { url: string; title: string }>(library: readonly T[]): T[][] {
  const byKey = new Map<string, T[]>();
  for (const row of library) {
    const urlKey = row.url ? `u:${normalizeUrlKey(row.url)}` : '';
    const titleKey = row.title.trim().toLowerCase().slice(0, 120);
    // Prefer URL grouping; fall back to exact-title grouping for imports without URLs.
    const key = urlKey || (titleKey ? `t:${titleKey}` : '');
    if (!key) continue;
    const list = byKey.get(key) ?? [];
    list.push(row);
    byKey.set(key, list);
  }
  return [...byKey.values()].filter((g) => g.length > 1);
}
