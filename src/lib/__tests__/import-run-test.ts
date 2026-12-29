/** @jest-environment node */
import { ApiError, NetworkError } from '@/lib/api/client';
import type { ImportLinksResult, ImportMoviesResult } from '@/lib/api/types';
import { fitLinks, fitMovies } from '@/lib/import/fit';
import { ImportCancelled, runLinkImport, runMovieImport } from '@/lib/import/run';
import { filmsPreview, filmsSummary, linksPreview, linksSummary } from '@/lib/import/summary';
import type { ImportMovie, ParsedReadLater } from '@/lib/import/types';

jest.mock('expo/fetch', () => ({ fetch: jest.fn() }));

const linkRows = (n: number) => Array.from({ length: n }, (_, i) => ({ url: `https://e.com/${i}` }));
const films = (n: number): ImportMovie[] => Array.from({ length: n }, (_, i) => ({ title: `Film ${i}`, status: 'done' }));
const added = (n: number): ImportLinksResult => ({ imported: n, skipped: 0, errors: [], warnings: [] });
const shelved = (n: number, unmatchedTitles: string[] = []): ImportMoviesResult => ({ imported: n, skipped: 0, unmatched: unmatchedTitles.length, unmatchedTitles });

/* Ported from the web app's `tests/import-services.test.mjs`: keep in sync. */
describe('chunked runners', () => {
  it('sums link results across chunks and reports progress', async () => {
    const sizes: number[] = [];
    const progress: string[] = [];
    const totals = await runLinkImport(linkRows(1200), {
      dryRun: false,
      send: async (chunk) => {
        sizes.push(chunk.length);
        return { imported: chunk.length - 1, skipped: 1, errors: [{ url: 'x', error: 'e' }], warnings: ['w'] };
      },
      onProgress: (done, total) => progress.push(`${done}/${total}`),
    });
    expect(sizes).toEqual([500, 500, 200]);
    expect(progress).toEqual(['500/1200', '1000/1200', '1200/1200']);
    expect(totals).toEqual({ imported: 1197, skipped: 3, errors: 3, warnings: ['w'] });
  });

  it('waits and retries a movie chunk after a 429, but not other errors', async () => {
    let calls = 0;
    const slept: number[] = [];
    const totals = await runMovieImport(films(1), {
      dryRun: true,
      sleep: async (ms) => void slept.push(ms),
      send: async () => {
        if (++calls === 1) throw new ApiError(429, 'Too many requests');
        return shelved(1);
      },
    });
    expect(calls).toBe(2);
    expect(slept).toEqual([20_000]);
    expect(totals.imported).toBe(1);
    await expect(runMovieImport(films(1), { dryRun: true, send: () => Promise.reject(new ApiError(500, 'boom')) })).rejects.toThrow(/boom/);
  });
});

describe('an import cut short', () => {
  const failSecond = (err: Error) => {
    let calls = 0;
    return async (chunk: unknown[]) => {
      if (++calls === 2) throw err;
      return added(chunk.length);
    };
  };

  it('keeps what was added and admits what it cannot know when the connection drops', async () => {
    const totals = await runLinkImport(linkRows(1200), { dryRun: false, send: failSecond(new NetworkError()) });
    expect(totals).toMatchObject({ imported: 500, stopped: { unsure: 500, left: 200 } });
  });

  it('counts a refused batch as not added', async () => {
    const totals = await runLinkImport(linkRows(1200), { dryRun: false, send: failSecond(new ApiError(429, 'x', 600)) });
    expect(totals.stopped).toEqual({ reason: 'Too many requests. Try again in 10 minutes.', unsure: 0, left: 700 });
  });

  it('throws on a dry run, which has nothing to keep', async () => {
    await expect(runLinkImport(linkRows(3000), { dryRun: true, send: failSecond(new NetworkError()) })).rejects.toThrow(NetworkError);
  });

  it('stops between batches when asked, letting the one in flight finish', async () => {
    const abort = new AbortController();
    const send = jest.fn(async (chunk: ImportMovie[]) => {
      abort.abort();
      return shelved(chunk.length);
    });
    const totals = await runMovieImport(films(250), { dryRun: false, signal: abort.signal, send });
    expect(send).toHaveBeenCalledTimes(1);
    expect(totals).toMatchObject({ imported: 100, stopped: { reason: 'You stopped the import.', unsure: 0, left: 150 } });
  });

  it('can be stopped while waiting for the lookup limit', async () => {
    const abort = new AbortController();
    const run = runMovieImport(films(1), {
      dryRun: true,
      signal: abort.signal,
      send: () => Promise.reject(new ApiError(429, 'x')),
      onWait: () => setTimeout(() => abort.abort(), 0),
    });
    await expect(run).rejects.toThrow(ImportCancelled);
  });

  it('gives up after six waits and reports the rest as not added', async () => {
    const sleep = jest.fn(async () => undefined);
    const totals = await runMovieImport(films(150), { dryRun: false, sleep, send: () => Promise.reject(new ApiError(429, 'x')) });
    expect(sleep).toHaveBeenCalledTimes(6);
    expect(totals).toMatchObject({ imported: 0, stopped: { unsure: 0, left: 150 } });
  });
});

describe('fitting rows to the server limits', () => {
  it('leaves oversized text behind and drops impossible dates', () => {
    const { links, tooLarge } = fitLinks([
      { url: 'https://e.com', contentHtml: 'x'.repeat(1_500_001), savedAt: -5, title: 't'.repeat(3000) },
      { url: 'https://e.com/2', contentHtml: '<p>ok</p>', savedAt: 5, folderName: 'F' },
    ]);
    expect(tooLarge).toBe(1);
    expect(links[0]).toEqual({ url: 'https://e.com', title: 't'.repeat(2000) });
    expect(links[1]).toEqual({ url: 'https://e.com/2', contentHtml: '<p>ok</p>', savedAt: 5, folderName: 'F' });
    expect(fitMovies([{ title: 'A', year: 12, status: 'done', date: '+012024-01-01' }])).toEqual([{ title: 'A', status: 'done' }]);
  });
});

describe('what the screen says', () => {
  const parsed: ParsedReadLater = { source: 'pocket', links: linkRows(3), invalid: 2, duplicates: 1 };

  it('counts repeats and unusable rows from the file with those from the server', () => {
    const totals = { imported: 1, skipped: 1, errors: 1, warnings: ['Folders are full.'] };
    expect(linksPreview(parsed, totals, []).facts.map((f) => f.count)).toEqual([1, 2, 3]);
    expect(linksSummary(parsed, totals, []).lines).toEqual(['Imported 1 link from Pocket (2 already saved, 3 not usable).', 'Folders are full.']);
  });

  it('is plain about a partial import', () => {
    const { title, lines } = linksSummary(
      { ...parsed, invalid: 0, duplicates: 0 },
      { imported: 500, skipped: 0, errors: 0, warnings: [], stopped: { reason: 'Offline.', unsure: 500, left: 1 } },
      [],
    );
    expect(title).toBe('Import stopped early');
    expect(lines).toEqual([
      'Imported 500 links from Pocket.',
      'Offline.',
      'The connection ended before KAMI confirmed 500 links, so some of those may have been added too.',
      '1 link was not added.',
      'Import the same file again to finish. Whatever is already there is skipped.',
    ]);
  });

  it('names films TMDB could not place, from every batch', async () => {
    const totals = await runMovieImport(films(150), { dryRun: false, send: async (chunk) => shelved(chunk.length - 1, [chunk[0].title]) });
    const list = { movies: films(150), duplicates: 0 };
    expect(filmsSummary(list, totals)).toMatchObject({
      lines: ['Imported 148 films from Letterboxd (2 unmatched).'],
      unmatched: { count: 2, titles: ['Film 0', 'Film 100'] },
    });
    expect(filmsPreview(list, totals).unmatched?.count).toBe(2);
  });
});
