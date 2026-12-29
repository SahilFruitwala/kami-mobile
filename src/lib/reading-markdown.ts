import type { LibraryItem } from '@/lib/api/types';

type Reading = Pick<LibraryItem, 'title' | 'author' | 'siteName' | 'highlights' | 'note' | 'canonicalUrl' | 'url'>;

/** An article's highlights and notes as Markdown. Same output as the web's "Copy reading" (`reader-view.tsx`); keep in sync. */
export function readingMarkdown(item: Reading): string {
  return [
    `# ${item.title}`,
    `${item.author ? `By ${item.author}, ` : ''}${item.siteName || ''}`,
    '',
    ...item.highlights.map((h) => `> ${h.text}${h.note ? `\n> \n> — marginalia: ${h.note}` : ''}`),
    ...(item.note ? ['', `Notes: ${item.note}`] : []),
    '',
    `Source: ${item.canonicalUrl || item.url}`,
  ].join('\n');
}
