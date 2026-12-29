/** Ported from the KAMI web repo (tests/bulk-save.test.mjs), plus what only mobile does: keeping links offline. */
import { ApiError, NetworkError } from '@/lib/api/client';
import type { BulkSaveBody } from '@/lib/api/library';
import type { BulkSaveLinksResult, LibraryItem } from '@/lib/api/types';
import { cleanTags, mergeOutcomes, outcomesOf, requestFailure, retryable, runBulkSave, summarize, type BulkLink, type BulkOutcome } from '@/lib/bulk-save';

const links = (n: number, from = 0): BulkLink[] => Array.from({ length: n }, (_, i) => ({ url: `https://example.com/${from + i}` }));
const urlsOf = (list: { url: string }[]) => list.map((l) => l.url);
const item = (url: string, extra: Partial<LibraryItem> = {}) =>
  ({ id: url, url, canonicalUrl: url, title: url, wordCount: 100, tags: [], folderId: null, ...extra }) as unknown as LibraryItem;
const allSaved = (body: BulkSaveBody): BulkSaveLinksResult => ({ saved: body.urls.map((u) => item(u)), skipped: [], errors: [], unread: [] });
const NONE = { folderId: null, tags: [] as string[] };
const statuses = (outcomes: BulkOutcome[]) => outcomes.map((o) => o.status);

async function run(
  list: BulkLink[],
  send: (body: BulkSaveBody, nth: number) => Promise<BulkSaveLinksResult>,
  { target = NONE, offline = () => false }: { target?: { folderId: string | null; tags: string[] }; offline?: () => boolean } = {},
) {
  let outcomes: BulkOutcome[] = [];
  const saved: LibraryItem[] = [];
  const sent: BulkSaveBody[] = [];
  const kept: string[] = [];
  await runBulkSave(list, target, {
    send: (body) => {
      sent.push(body);
      return send(body, sent.length);
    },
    isOffline: async () => offline(),
    keep: async (urls) => void kept.push(...urls),
    onChunk: async (chunk, items) => {
      outcomes = mergeOutcomes(outcomes, chunk);
      saved.push(...items);
      return true;
    },
  });
  return { outcomes, saved, sent, kept };
}

describe('one answered request', () => {
  it('tells saved, unread, already and failed apart, with reasons', () => {
    const list = links(5);
    const [a, b, c, d, e] = urlsOf(list);
    const outcomes = outcomesOf(list, {
      saved: [item(a), item(b)],
      skipped: [c],
      errors: [
        { url: d, error: 'That address cannot be fetched.' },
        { url: e, error: "KAMI couldn't store this one.", retry: true },
      ],
      unread: [{ url: b, reason: "The page wasn't found (404)." }],
    });
    expect(statuses(outcomes)).toEqual(['saved', 'unread', 'already', 'failed', 'failed']);
    expect(outcomes[1].reason).toBe("The page wasn't found (404).");
    expect(outcomes[3].reason).toBe('That address cannot be fetched.');
    // An address that can't be saved won't do better next time.
    expect(urlsOf(retryable(outcomes))).toEqual([e]);
  });

  it('works with an older server, which has no `unread` or `retry`', () => {
    const outcomes = outcomesOf([{ url: 'https://example.com' }, { url: 'https://example.com/b' }, { url: 'https://example.com/c' }], {
      saved: [item('https://example.com/', { wordCount: 0 }), item('https://example.com/b')],
      skipped: [],
      errors: [{ url: 'https://example.com/c', error: 'No.' }],
    });
    expect(statuses(outcomes)).toEqual(['unread', 'saved', 'failed']);
    expect(outcomes[0].reason).toBeTruthy();
    expect(retryable(outcomes)).toEqual([]);
  });

  it('believes the server about which pages had no text', () => {
    const [link] = links(1);
    expect(statuses(outcomesOf([link], { saved: [item(link.url, { wordCount: 0 })], skipped: [], errors: [], unread: [] }))).toEqual(['saved']);
  });

  it("never claims a link was saved when the answer doesn't show it", () => {
    const [a, b, c] = links(3);
    const outcomes = outcomesOf([a, b, c], { saved: [item(a.url)], skipped: [], errors: [{ url: c.url, error: 'No.' }] });
    expect(statuses(outcomes)).toEqual(['saved', 'failed', 'failed']);
    expect(outcomes[1].reason).toMatch(/didn't say/);
    expect(urlsOf(retryable(outcomes))).toEqual([b.url]);
  });

  it('knows a saved article whose address changed on the way', () => {
    const [a, b] = links(2);
    const saved = [item('https://example.com/moved'), item(b.url)];
    expect(statuses(outcomesOf([a, b], { saved, skipped: [], errors: [], unread: [] }))).toEqual(['saved', 'saved']);
  });

  it('keeps links apart that differ only in case', () => {
    const [a, b] = ['https://youtu.be/abC', 'https://youtu.be/aBc'];
    const outcomes = outcomesOf([{ url: a }, { url: b }], { saved: [item(a)], skipped: [], errors: [{ url: b, error: 'No.' }], unread: [] });
    expect(statuses(outcomes)).toEqual(['saved', 'failed']);
  });
});

describe('sending many links', () => {
  it('splits into tens and sends the folder and tags with each', async () => {
    const { sent, outcomes } = await run(links(23), async (b) => allSaved(b), { target: { folderId: 'f1', tags: ['tea'] } });
    expect(sent.map((b) => b.urls.length)).toEqual([10, 10, 3]);
    for (const body of sent) expect(body).toMatchObject({ folderId: 'f1', tags: ['tea'] });
    expect(outcomes.every((o) => o.status === 'saved')).toBe(true);
  });

  it('sends only `urls` when no folder or tag is chosen', async () => {
    const { sent } = await run(links(1), async (b) => allSaved(b));
    expect(Object.keys(sent[0])).toEqual(['urls']);
  });

  it("marks only the failed request's links, and still sends the rest", async () => {
    const { outcomes, saved, sent } = await run(links(30), async (b, nth) => {
      if (nth === 2) throw new ApiError(500, 'Something went wrong. Please try again.');
      return allSaved(b);
    });
    expect(sent).toHaveLength(3);
    expect(saved).toHaveLength(20);
    expect(urlsOf(retryable(outcomes))).toEqual(urlsOf(links(10, 10)));
    expect(outcomes[10].reason).toBeTruthy();
  });

  it('carries on after a dropped connection, or an answer cut off halfway', async () => {
    const { outcomes, sent } = await run(links(30), async (b, nth) => {
      if (nth === 1) throw new NetworkError();
      if (nth === 2) return null as unknown as BulkSaveLinksResult;
      return allSaved(b);
    });
    expect(sent).toHaveLength(3);
    expect(outcomes[0].reason).toBe('The connection to KAMI dropped.');
    expect(outcomes[10]).toMatchObject({ status: 'failed', retry: true });
    expect(outcomes[29].status).toBe('saved');
  });

  it.each([
    ['over the limit', new ApiError(429, 'Too many requests')],
    ['signed out', new ApiError(401, 'Unauthorized')],
    ['the folder is gone', new ApiError(404, "That folder isn't in your library any more.")],
  ])('stops sending when %s, keeping what was saved and offering the rest again', async (_name, err) => {
    const { outcomes, sent } = await run(links(30), async (b, nth) => {
      if (nth === 2) throw err;
      return allSaved(b);
    });
    expect(sent).toHaveLength(2);
    expect(outcomes.filter((o) => o.status === 'saved')).toHaveLength(10);
    expect(retryable(outcomes)).toHaveLength(20);
    expect(outcomes.slice(10).every((o) => o.reason)).toBe(true);
  });

  it('fails an over-long link by itself, without sending it', async () => {
    const long = { url: `https://example.com/${'a'.repeat(2000)}` };
    const { outcomes, sent } = await run([...links(2), long], async (b) => allSaved(b));
    expect(sent[0].urls).toHaveLength(2);
    expect(outcomes.find((o) => o.url === long.url)).toMatchObject({ status: 'failed', retry: false });
    expect(outcomes.filter((o) => o.status === 'saved')).toHaveLength(2);
  });

  it('stops at once when the run is abandoned', async () => {
    let calls = 0;
    await runBulkSave(links(30), NONE, {
      send: async (b) => ((calls += 1), allSaved(b)),
      isOffline: async () => false,
      keep: async () => undefined,
      onChunk: async () => false,
    });
    expect(calls).toBe(1);
  });
});

describe('offline', () => {
  it('keeps every link on the device without sending', async () => {
    const { outcomes, sent, kept } = await run(links(12), async (b) => allSaved(b), { offline: () => true });
    expect(sent).toHaveLength(0);
    expect(kept).toEqual(urlsOf(links(12)));
    expect(outcomes.every((o) => o.status === 'kept')).toBe(true);
    expect(summarize(outcomes)).toBe('12 saved offline.');
  });

  it('going offline midway: the lost request stays unproven, links never sent are kept', async () => {
    let offline = false;
    const send = async (b: BulkSaveBody, nth: number) => {
      if (nth === 1) return allSaved(b);
      offline = true;
      throw new NetworkError();
    };
    const { outcomes, kept } = await run(links(30), send, { offline: () => offline });
    expect(new Set(statuses(outcomes.slice(0, 10)))).toEqual(new Set(['saved']));
    expect(outcomes[10]).toMatchObject({ status: 'failed', reason: "You're offline.", retry: true });
    expect(kept).toEqual(urlsOf(links(10, 20)));
    // The server may have them: a new offline copy would overwrite its article, so they wait.
    const again = await run(retryable(outcomes), send, { offline: () => true });
    expect(again.kept).toEqual([]);
    expect(retryable(again.outcomes)).toEqual(retryable(outcomes));
  });
});

describe('retrying', () => {
  it('turns a request whose answer was lost into `already`, not a failure', async () => {
    const stored = new Set<string>();
    let drop = true;
    const send = async (body: BulkSaveBody): Promise<BulkSaveLinksResult> => {
      const skipped = body.urls.filter((u) => stored.has(u));
      const fresh = body.urls.filter((u) => !stored.has(u));
      for (const u of fresh) stored.add(u);
      if (drop) {
        drop = false;
        throw new NetworkError();
      }
      return { saved: fresh.map((u) => item(u)), skipped, errors: [], unread: [] };
    };
    const first = await run(links(3), send);
    expect(statuses(first.outcomes)).toEqual(['failed', 'failed', 'failed']);
    const second = await run(retryable(first.outcomes), send);
    const merged = mergeOutcomes(first.outcomes, second.outcomes);
    expect(statuses(merged)).toEqual(['already', 'already', 'already']);
    expect(summarize(merged)).toBe('3 already in your library.');
  });

  it('keeps the order and the untouched outcomes', () => {
    const before: BulkOutcome[] = [{ url: 'a', status: 'saved' }, { url: 'b', status: 'failed', retry: true }, { url: 'c', status: 'already' }];
    expect(statuses(mergeOutcomes(before, [{ url: 'b', status: 'saved' }]))).toEqual(['saved', 'saved', 'already']);
  });
});

describe('what people read', () => {
  it('sums up in one line', () => {
    const of = (...list: BulkOutcome['status'][]) => summarize(list.map((status, i) => ({ url: String(i), status })));
    expect(of('saved')).toBe('Saved 1 link.');
    expect(of('saved', 'unread', 'kept', 'already', 'failed')).toBe('Saved 2 links, 1 saved offline, 1 already in your library, 1 not saved.');
  });

  it('never passes on what the network layer said', () => {
    expect(requestFailure(new ApiError(500, 'connect ECONNREFUSED 10.0.0.4'), false).reason).not.toMatch(/10\.0/);
  });

  it('tidies tags and drops repeats, ignoring case', () => {
    expect(cleanTags(' green, Green,, black  tea '.split(','))).toEqual(['green', 'black tea']);
  });
});
