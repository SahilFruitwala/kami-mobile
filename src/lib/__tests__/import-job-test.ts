/** @jest-environment node */
import { http as rest, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

import { showToast } from '@/components/toast';
import { invalidateShelves } from '@/hooks/use-shelves';
import { setTokenProvider } from '@/lib/api/client';
import { getMeta } from '@/lib/db';
import { dismissImport, importBooks, importLetterboxd, importReadLater, useImportJob, watchImport } from '@/lib/import/job';
import { syncNow } from '@/lib/sync/bootstrap';

const mockFiles: Record<string, string> = {};
jest.mock('expo/fetch', () => ({ fetch: (...args: Parameters<typeof fetch>) => globalThis.fetch(...args) }));
jest.mock('expo-file-system', () => ({
  File: jest.fn((path: string) => ({
    bytes: async () => new TextEncoder().encode(mockFiles[path]),
    text: async () => mockFiles[path],
  })),
}));
jest.mock('@/lib/db', () => ({ getMeta: jest.fn() }));
jest.mock('@/lib/library-import', () => ({ importLibraryFile: jest.fn() }));
jest.mock('@/lib/sync/bootstrap', () => ({ syncNow: jest.fn() }));
jest.mock('@/hooks/use-shelves', () => ({ invalidateShelves: jest.fn(async () => undefined) }));
jest.mock('@/components/toast', () => ({ showToast: jest.fn() }));
jest.mock('@/lib/query-client', () => ({ queryClient: {} }));

const LINKS = 'https://kami.test/api/library/import-links';
const FILMS = 'https://kami.test/api/shelves/movie/import';
const server = setupServer();
beforeAll(() => {
  setTokenProvider(async () => 't');
  server.listen({ onUnhandledRequest: 'error' });
});
afterAll(() => server.close());

let unwatch: () => void;
beforeEach(() => {
  server.resetHandlers();
  jest.clearAllMocks();
  jest.mocked(getMeta).mockResolvedValue('u');
  jest.mocked(syncNow).mockResolvedValue(undefined);
  useImportJob.setState({ userId: null, current: { step: 'idle' } });
  unwatch = watchImport();
});
afterEach(() => unwatch());

const pick = (name: string, contents: string) => {
  mockFiles[name] = contents;
  return { name, uri: name };
};
const pocket = (n: number) => pick('pocket.csv', ['title,url,time_added,tags,status', ...Array.from({ length: n }, (_, i) => `T${i},https://e.com/${i},1700000000,a|b,archive`)].join('\n'));
const current = () => useImportJob.getState().current;
async function confirm() {
  const step = current();
  if (step.step !== 'preview') throw new Error(`Not a preview: ${JSON.stringify(step)}`);
  await step.confirm();
}

type Body = { links: { url: string }[]; movies: { title: string }[]; dryRun?: boolean };
/** A server that remembers what it was sent. */
function acceptLinks(fail?: (call: number) => Response | undefined) {
  const saved = new Set<string>();
  const commits: Body[] = [];
  const checks: Body[] = [];
  server.use(
    rest.post(LINKS, async ({ request }) => {
      const body = (await request.json()) as Body;
      const fresh = body.links.filter((l) => !saved.has(l.url));
      (body.dryRun ? checks : commits).push(body);
      const refused = body.dryRun ? undefined : fail?.(commits.length);
      if (refused) return refused;
      if (!body.dryRun) for (const l of fresh) saved.add(l.url);
      return HttpResponse.json({ imported: fresh.length, skipped: body.links.length - fresh.length, errors: [], warnings: [] });
    }),
  );
  return { saved, commits, checks };
}

describe('links', () => {
  it('previews without writing, imports on confirm, then syncs', async () => {
    const { saved, commits, checks } = acceptLinks();
    await importReadLater(pocket(2), 'u');
    expect(current()).toMatchObject({ step: 'preview', preview: { fresh: 2 } });
    expect(saved.size).toBe(0);
    expect(checks[0].links[0]).toEqual({ url: 'https://e.com/0' });
    expect(syncNow).toHaveBeenCalledTimes(1);

    await confirm();
    expect(commits[0].links[0]).toEqual({ url: 'https://e.com/0', title: 'T0', savedAt: 1_700_000_000_000, tags: ['a', 'b'], archived: true });
    expect(current()).toMatchObject({ step: 'done', summary: { title: 'Import finished', lines: ['Imported 2 links from Pocket.'] } });
    expect(syncNow).toHaveBeenCalledTimes(2);
    dismissImport();
    expect(current()).toEqual({ step: 'idle' });
  });

  it('reports a dropped connection truthfully, and importing again adds only the rest', async () => {
    const { saved } = acceptLinks((call) => (call === 2 ? HttpResponse.error() : undefined));
    await importReadLater(pocket(1100), 'u');
    await confirm();
    expect(current()).toMatchObject({ step: 'done', summary: { title: 'Import stopped early' } });
    expect(JSON.stringify(current())).toContain('Imported 500 links from Pocket');
    expect(syncNow).toHaveBeenCalledTimes(2);

    dismissImport();
    await importReadLater(pocket(1100), 'u');
    expect(current()).toMatchObject({ preview: { fresh: 600 } });
    await confirm();
    expect(JSON.stringify(current())).toContain('Imported 600 links from Pocket (500 already saved)');
    expect(saved.size).toBe(1100);
  });

  it('carries on without the screen and says how it ended', async () => {
    acceptLinks();
    await importReadLater(pocket(1), 'u');
    unwatch();
    await confirm();
    expect(showToast).toHaveBeenCalledWith('Import finished. Imported 1 link from Pocket.');
    expect(current().step).toBe('done');
  });

  it('sends nothing more once another account is on the device', async () => {
    const { commits } = acceptLinks();
    await importReadLater(pocket(600), 'u');
    jest.mocked(getMeta).mockResolvedValueOnce('u').mockResolvedValueOnce('u').mockResolvedValueOnce('u').mockResolvedValue('someone else');
    await confirm();
    expect(commits).toHaveLength(1);
    expect(JSON.stringify(current())).toContain('The account on this device changed.');
    expect(syncNow).toHaveBeenCalledTimes(1);
  });

  it('explains an older server and a file it cannot read', async () => {
    server.use(rest.post(LINKS, () => HttpResponse.json({ error: 'Not found' }, { status: 404 })));
    await importReadLater(pocket(1), 'u');
    expect(current()).toMatchObject({ step: 'failed', message: expect.stringContaining('needs an update') });
    await importReadLater(pick('x.csv', 'a,b\n1,2'), 'u');
    expect(current()).toMatchObject({ step: 'failed', message: expect.stringContaining("Couldn't tell which app") });
  });
});

describe('films and books', () => {
  it('previews, imports, names unmatched films and refreshes the shelves', async () => {
    const sent: Body[] = [];
    server.use(
      rest.post(FILMS, async ({ request }) => {
        sent.push((await request.json()) as Body);
        return HttpResponse.json({ imported: 1, skipped: 0, unmatched: 1, unmatchedTitles: ['Ghost (2001)'] });
      }),
    );
    await importLetterboxd(pick('ratings.csv', 'Date,Name,Year,Letterboxd URI,Rating\n2024-01-02,Heat,1995,https://boxd.it/a,4.5\n2024-01-02,Ghost,2001,https://boxd.it/b,3'), 'u');
    expect(invalidateShelves).not.toHaveBeenCalled();
    await confirm();
    expect(sent.map((b) => b.dryRun)).toEqual([true, false]);
    expect(sent[1].movies[0]).toEqual({ title: 'Heat', year: 1995, rating: 4.5, status: 'done', letterboxdUri: 'https://boxd.it/a', date: '2024-01-02' });
    expect(current()).toMatchObject({ step: 'done', summary: { unmatched: { count: 1, titles: ['Ghost (2001)'] } } });
    expect(invalidateShelves).toHaveBeenCalledTimes(1);
  });

  it('still imports book lists straight away', async () => {
    server.use(rest.post('https://kami.test/api/shelves/book/import', () => HttpResponse.json({ imported: 1, skipped: 2 })));
    await importBooks(pick('g.csv', 'Title,Exclusive Shelf\nDune,read'), 'u');
    expect(current()).toMatchObject({ step: 'done', summary: { lines: ['Shelved 1 book from Goodreads (2 already on your shelf).'] } });
    expect(invalidateShelves).toHaveBeenCalled();
  });
});
