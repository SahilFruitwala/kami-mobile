import { File } from 'expo-file-system';
import { create } from 'zustand';

import { showToast } from '@/components/toast';
import { invalidateShelves } from '@/hooks/use-shelves';
import { isApiError } from '@/lib/api/client';
import { describeError } from '@/lib/api/errors';
import { libraryApi } from '@/lib/api/library';
import { shelvesApi } from '@/lib/api/shelves';
import { getMeta } from '@/lib/db';
import { plural } from '@/lib/format';
import { parseBookCsv } from '@/lib/goodreads';
import { importLibraryFile } from '@/lib/library-import';
import { queryClient } from '@/lib/query-client';
import { syncNow } from '@/lib/sync/bootstrap';

import { fitLinks, fitMovies } from './fit';
import { parseLetterboxdFile } from './letterboxd';
import { parseReadLaterFile } from './read-later';
import { ImportCancelled, runLinkImport, runMovieImport } from './run';
import { filmsPreview, filmsSummary, librarySummary, linksPreview, linksSummary, tooLargeNote, type Preview, type Summary } from './summary';
import { READ_LATER_LABELS, type ImportLink, type ImportMovie, type ParsedReadLater } from './types';

/**
 * The one import that can be running. It lives outside the import screen, so leaving the screen
 * doesn't cut it off or lose its result: coming back shows where it is or how it ended.
 */

export type PickedFile = { name: string; uri: string };

type Step =
  | { step: 'idle' }
  /** `stop` is there while stopping is possible, and gone once it has been asked for. */
  | { step: 'working'; label: string; done?: number; total?: number; stop?: () => void }
  | { step: 'preview'; preview: Preview; confirm: () => Promise<void> }
  | { step: 'done'; summary: Summary }
  | { step: 'failed'; message: string };

type State = {
  /** Whose import this is. Another account must never see it, or have it sent to theirs. */
  userId: string | null;
  current: Step;
};

const idle: Step = { step: 'idle' };
export const useImportJob = create<State>(() => ({ userId: null, current: idle }));

let run = 0;
let controller: AbortController | null = null;
/** Set while the import screen is showing; a result that lands without it is announced in a toast. */
let watching = false;

export function watchImport() {
  watching = true;
  return () => {
    watching = false;
  };
}

/** Put away a preview, a result or an error. A running import stays. */
export function dismissImport() {
  if (useImportJob.getState().current.step !== 'working') useImportJob.setState({ current: idle });
}

type Job = {
  signal: AbortSignal;
  show: (step: Step) => void;
  /** Show progress with a Stop button; the batch in flight always finishes. */
  track: (label: string, total: number) => { advance: (done: number) => void; say: (label: string) => void };
  /** Throws once the account on this device is no longer the one the import was started for. */
  checkUser: () => Promise<void>;
};

/** Run one stage of an import. Does nothing while another one is working for the same account. */
async function start(userId: string, stage: (job: Job) => Promise<void>) {
  const { userId: owner, current } = useImportJob.getState();
  if (current.step === 'working' && owner === userId) return;
  controller?.abort();
  const mine = ++run;
  const abort = new AbortController();
  controller = abort;

  const show = (step: Step) => {
    if (mine !== run) return;
    useImportJob.setState({ userId, current: step });
    if (watching) return;
    if (step.step === 'done') showToast(`${step.summary.title}. ${step.summary.lines[0]}`);
    else if (step.step === 'preview') showToast('Your import is ready to review');
    else if (step.step === 'failed') showToast(`Import failed. ${step.message}`);
  };
  const track: Job['track'] = (label, total) => {
    let at = 0;
    const paint = (text = label) => {
      const stopping = abort.signal.aborted;
      show({ step: 'working', label: stopping ? 'Stopping after this batch…' : text, done: at, total, stop: stopping ? undefined : stop });
    };
    const stop = () => {
      abort.abort();
      paint();
    };
    paint();
    return {
      advance: (done) => {
        at = done;
        paint();
      },
      say: paint,
    };
  };

  show({ step: 'working', label: 'Reading file…' });
  try {
    // Null until the first sync on this device.
    const holder = await getMeta('userId');
    const checkUser = async () => {
      const now = await getMeta('userId');
      if (now !== userId && (now || holder)) throw new Error('The account on this device changed.');
    };
    await checkUser();
    await stage({ signal: abort.signal, show, track, checkUser });
  } catch (e) {
    show(e instanceof ImportCancelled ? idle : { step: 'failed', message: describeError(e, 'Could not read that file.') });
  }
}

/** A 404 from an import address means the server predates it. */
const orOutdated = (what: string) => (e: unknown) => {
  throw isApiError(e, 404) ? new Error(`This KAMI server can't import ${what} yet. It needs an update.`) : e;
};

const readBytes = (file: PickedFile) => new File(file.uri).bytes();

/* ---------- Pocket, Instapaper, Matter, Omnivore ---------- */

export const importReadLater = (file: PickedFile, userId: string) =>
  start(userId, async ({ signal, show, track, checkUser }) => {
    const parsed = parseReadLaterFile(file.name, await readBytes(file));
    if (!parsed.links.length) {
      const why = parsed.invalid ? ` (${parsed.invalid} had no usable address).` : '.';
      throw new Error(`No saved links found in that ${READ_LATER_LABELS[parsed.source]} export${why}`);
    }
    const { links, tooLarge } = fitLinks(parsed.links);
    const notes = tooLarge ? [tooLargeNote(tooLarge)] : [];

    show({ step: 'working', label: 'Checking your library…' });
    // Sends articles saved offline first, so the server knows about them and skips them.
    await syncNow(userId);
    const checking = track('Checking your library…', links.length);
    // Only addresses are looked at in a dry run, so whole articles aren't uploaded twice.
    const addresses = links.map(({ url }) => ({ url }));
    const found = await runLinkImport(addresses, {
      dryRun: true,
      signal,
      send: async (chunk) => {
        await checkUser();
        return libraryApi.importLinks(chunk, { dryRun: true }).catch(orOutdated('links'));
      },
      onProgress: checking.advance,
    });
    // Stopped while the last batch was out.
    if (signal.aborted) throw new ImportCancelled();

    show({
      step: 'preview',
      preview: linksPreview(parsed, found, notes),
      confirm: () => start(userId, (job) => commitLinks(job, userId, parsed, links, notes)),
    });
  });

async function commitLinks({ signal, show, track, checkUser }: Job, userId: string, parsed: ParsedReadLater, links: ImportLink[], notes: string[]) {
  const importing = track('Importing links…', links.length);
  const totals = await runLinkImport(links, {
    dryRun: false,
    signal,
    send: async (chunk) => {
      await checkUser();
      return libraryApi.importLinks(chunk).catch(orOutdated('links'));
    },
    onProgress: importing.advance,
  });
  const extra = [...notes];
  if (totals.imported || totals.stopped?.unsure) {
    show({ step: 'working', label: 'Updating your library…' });
    try {
      await checkUser();
      await syncNow(userId);
    } catch {
      extra.push('Your library could not be refreshed yet. New links show up at the next sync.');
    }
  }
  show({ step: 'done', summary: linksSummary(parsed, totals, extra) });
}

/* ---------- Letterboxd ---------- */

/** Matching and importing both search TMDB, so both can take minutes and meet its limit. */
function sendFilms({ signal, track, checkUser }: Job, movies: ImportMovie[], dryRun: boolean) {
  const label = dryRun ? 'Matching films on TMDB…' : 'Importing films…';
  const progress = track(label, movies.length);
  return runMovieImport(movies, {
    dryRun,
    signal,
    send: async (chunk) => {
      await checkUser();
      return shelvesApi.movies.importMovies(chunk, { dryRun }).catch(orOutdated('films'));
    },
    onProgress: progress.advance,
    onWait: () => progress.say('Waiting for the film lookup limit to reset…'),
  });
}

export const importLetterboxd = (file: PickedFile, userId: string) =>
  start(userId, async (job) => {
    const parsed = parseLetterboxdFile(file.name, await readBytes(file));
    if (!parsed.movies.length) throw new Error('No films found in that Letterboxd export.');
    const movies = fitMovies(parsed.movies);
    const found = await sendFilms(job, movies, true);
    if (job.signal.aborted) throw new ImportCancelled();
    job.show({
      step: 'preview',
      preview: filmsPreview(parsed, found),
      confirm: () =>
        start(userId, async (commit) => {
          const totals = await sendFilms(commit, movies, false);
          if (totals.imported || totals.stopped?.unsure) void invalidateShelves(queryClient);
          commit.show({ step: 'done', summary: filmsSummary(parsed, totals) });
        }),
    });
  });

/* ---------- KAMI library, OPML, book lists ---------- */

/** A KAMI library JSON export, or the links from an OPML file. */
export const importLibrary = (file: PickedFile, userId: string) =>
  start(userId, async ({ show }) => {
    const contents = await new File(file.uri).text();
    const totals = await importLibraryFile(file.name, contents, userId, (done, total) =>
      show({ step: 'working', label: 'Importing articles…', done, total }),
    );
    show({ step: 'done', summary: librarySummary(totals) });
  });

/** Bulk-add books from a Goodreads or StoryGraph CSV export. */
export const importBooks = (file: PickedFile, userId: string) =>
  start(userId, async ({ show }) => {
    const { source, books } = parseBookCsv(await new File(file.uri).text());
    const from = source === 'storygraph' ? 'StoryGraph' : 'Goodreads';
    if (!books.length) throw new Error(`No books found in that ${from} export.`);
    show({ step: 'working', label: 'Importing books…' });
    const { imported, skipped } = await shelvesApi.books.importBooks(source, books);
    void invalidateShelves(queryClient);
    show({
      step: 'done',
      summary: {
        title: 'Import finished',
        lines: [`Shelved ${plural(imported, 'book')} from ${from}${skipped ? ` (${skipped} already on your shelf)` : ''}.`],
        unmatched: null,
      },
    });
  });
