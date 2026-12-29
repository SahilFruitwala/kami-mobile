import { ApiError, NetworkError } from '@/lib/api/client';
import { describeError } from '@/lib/api/errors';
import type { ImportLinksResult, ImportMoviesResult } from '@/lib/api/types';

import type { ImportLink, ImportMovie } from './types';

/**
 * Sending an import in batches. Same batches, limits and 429 waits as the web's
 * `src/lib/import/run.ts`: keep in sync. Mobile adds stopping: an import that ends early hands back
 * what it had done instead of throwing it away. (A dry run changes nothing, so it still throws.)
 */

/** Rows per commit request: small enough to show progress and stay inside a function timeout. */
export const LINK_COMMIT_CHUNK = 500;
/** Rows per dry-run request (reads only). */
export const LINK_PREVIEW_CHUNK = 2000;
/** Films per request: each is a TMDB search, and lookups are limited to 240 a minute. */
export const MOVIE_CHUNK = 100;
/** Keep request bodies (Matter zips carry article HTML) well under host body limits. */
const MAX_BODY_BYTES = 3_000_000;

/** Split links into requests of at most `rows` rows and ~3 MB of article HTML. */
export function chunkLinks(links: ImportLink[], rows: number): ImportLink[][] {
  const chunks: ImportLink[][] = [];
  let current: ImportLink[] = [];
  let bytes = 0;
  for (const link of links) {
    const size = (link.contentHtml?.length ?? 0) + 500;
    if (current.length > 0 && (current.length >= rows || bytes + size > MAX_BODY_BYTES)) {
      chunks.push(current);
      current = [];
      bytes = 0;
    }
    current.push(link);
    bytes += size;
  }
  if (current.length > 0) chunks.push(current);
  return chunks;
}

/** An import that ended before its last batch. */
export type Stopped = {
  reason: string;
  /** Rows in a batch that got no clear answer: the server may have added some of them. */
  unsure: number;
  /** Rows that were never added: refused with their batch, or not sent. */
  left: number;
};

export type LinkTotals = { imported: number; skipped: number; errors: number; warnings: string[]; stopped?: Stopped };
export type MovieTotals = { imported: number; skipped: number; unmatched: number; unmatchedTitles: string[]; stopped?: Stopped };

type RunOptions<Row, Result> = {
  dryRun: boolean;
  send: (chunk: Row[], dryRun: boolean) => Promise<Result>;
  onProgress?: (done: number, total: number) => void;
  /** Aborting ends the run before the next batch; the one in flight is allowed to finish. */
  signal?: AbortSignal;
};

export class ImportCancelled extends Error {
  constructor() {
    super('You stopped the import.');
    this.name = 'ImportCancelled';
  }
}

/** Without an answer, or with a server error, a batch may have been written all the same. */
const mayHaveLanded = (err: unknown) => err instanceof NetworkError || (err instanceof ApiError && err.status >= 500);

/** Send the batches in order; returns why it stopped early, if it did. */
async function runChunks<Row, Result>(
  chunks: Row[][],
  { dryRun, send, onProgress, signal }: RunOptions<Row, Result>,
  add: (res: Result) => void,
): Promise<{ stopped?: Stopped }> {
  const total = chunks.reduce((n, c) => n + c.length, 0);
  let done = 0;
  for (const chunk of chunks) {
    try {
      if (signal?.aborted) throw new ImportCancelled();
      add(await send(chunk, dryRun));
    } catch (err) {
      if (dryRun) throw err;
      const unsure = mayHaveLanded(err) ? chunk.length : 0;
      return { stopped: { reason: describeError(err), unsure, left: total - done - unsure } };
    }
    done += chunk.length;
    onProgress?.(done, total);
  }
  return {};
}

export async function runLinkImport(links: ImportLink[], opts: RunOptions<ImportLink, ImportLinksResult>): Promise<LinkTotals> {
  const totals: LinkTotals = { imported: 0, skipped: 0, errors: 0, warnings: [] };
  const end = await runChunks(chunkLinks(links, opts.dryRun ? LINK_PREVIEW_CHUNK : LINK_COMMIT_CHUNK), opts, (res) => {
    totals.imported += res.imported;
    totals.skipped += res.skipped;
    totals.errors += res.errors.length;
    for (const w of res.warnings ?? []) if (!totals.warnings.includes(w)) totals.warnings.push(w);
  });
  return { ...totals, ...end };
}

const RATE_LIMIT_RETRIES = 6;
const RATE_LIMIT_WAIT_MS = 20_000;

/** Wait, or less when the run is stopped meanwhile. */
const pause = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve) => {
    const end = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', end);
      resolve();
    };
    const timer = setTimeout(end, ms);
    signal?.addEventListener('abort', end);
  });

/** A 429 (TMDB lookup budget spent) pauses and retries the same batch, so a big list just takes a while. */
export async function runMovieImport(
  movies: ImportMovie[],
  opts: RunOptions<ImportMovie, ImportMoviesResult> & {
    /** Called before each pause for the lookup limit. */
    onWait?: () => void;
    sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  },
): Promise<MovieTotals> {
  const { signal, onWait, sleep = pause } = opts;
  const chunks: ImportMovie[][] = [];
  for (let i = 0; i < movies.length; i += MOVIE_CHUNK) chunks.push(movies.slice(i, i + MOVIE_CHUNK));

  const send = async (chunk: ImportMovie[], dryRun: boolean) => {
    for (let attempt = 0; ; attempt++) {
      try {
        return await opts.send(chunk, dryRun);
      } catch (err) {
        const limited = err instanceof ApiError && err.status === 429;
        if (!limited || attempt >= RATE_LIMIT_RETRIES) throw err;
        onWait?.();
        await sleep(RATE_LIMIT_WAIT_MS, signal);
        if (signal?.aborted) throw new ImportCancelled();
      }
    }
  };

  const totals: MovieTotals = { imported: 0, skipped: 0, unmatched: 0, unmatchedTitles: [] };
  const end = await runChunks(chunks, { ...opts, send }, (res) => {
    totals.imported += res.imported;
    totals.skipped += res.skipped;
    totals.unmatched += res.unmatched;
    totals.unmatchedTitles.push(...res.unmatchedTitles);
  });
  return { ...totals, ...end };
}
