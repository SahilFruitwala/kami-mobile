import type { ImportLink, ImportMovie } from './types';

/**
 * Rows cut to what the server accepts (web `importLinkSchema` / `importMoviesBody`: keep in sync).
 * One value over a limit would have it refuse the whole batch, not just that row.
 */

const CONTENT_MAX = 1_500_000;
const TEXT_MAX = 20_000;
const DATE_MAX = 8_640_000_000_000_000;

const epoch = (ms: number | undefined) => (ms !== undefined && Number.isInteger(ms) && ms >= 0 && ms <= DATE_MAX ? ms : undefined);

/** `tooLarge` counts articles whose offline text had to be left behind. */
export function fitLinks(links: ImportLink[]): { links: ImportLink[]; tooLarge: number } {
  let tooLarge = 0;
  const fitted = links.map((link): ImportLink => {
    const large = (link.contentHtml?.length ?? 0) > CONTENT_MAX;
    if (large) tooLarge += 1;
    return {
      ...link,
      title: link.title?.slice(0, 2000),
      author: link.author?.slice(0, 2000),
      tags: link.tags?.slice(0, 200).map((t) => t.slice(0, 500)),
      savedAt: epoch(link.savedAt),
      contentHtml: large ? undefined : link.contentHtml,
      folderName: link.folderName?.slice(0, 500),
      highlights: link.highlights?.slice(0, 1000).map((h) => ({
        text: h.text.slice(0, TEXT_MAX),
        note: h.note?.slice(0, TEXT_MAX),
        createdAt: epoch(h.createdAt),
      })),
    };
  });
  return { links: fitted, tooLarge };
}

export const fitMovies = (movies: ImportMovie[]): ImportMovie[] =>
  movies.map((m) => ({
    ...m,
    title: m.title.slice(0, 500),
    year: m.year && m.year >= 1800 && m.year <= 3000 ? m.year : undefined,
    letterboxdUri: m.letterboxdUri && m.letterboxdUri.length <= 500 ? m.letterboxdUri : undefined,
    date: m.date && /^\d{4}-\d{2}-\d{2}$/.test(m.date) ? m.date : undefined,
  }));
