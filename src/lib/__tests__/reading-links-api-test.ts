import { QueryClient } from '@tanstack/react-query';

import { announceLinks, linkKeys } from '@/hooks/use-reading-links';
import { compassApi } from '@/lib/api/compass';
import { readingLinksApi, type HabitLinkEvent, type LinkOutcome } from '@/lib/api/reading-links';
import { shelvesApi } from '@/lib/api/shelves';

const mockFetch = jest.fn();
jest.mock('expo/fetch', () => ({ fetch: (...args: unknown[]) => mockFetch(...args) }));
jest.mock('@/hooks/use-compass', () => ({ compassKeys: { all: ['compass'] } }));
jest.mock('@/lib/storage', () => ({ storage: { getItem: () => null, setItem: jest.fn() } }));

const reply = (status: number, body?: unknown) => ({ status, ok: status < 400, headers: { get: () => null }, json: async () => body });
const sent = () => mockFetch.mock.calls.map(([url, init]) => `${init.method} ${new URL(url).pathname}${new URL(url).search} ${init.body ?? ''}`.trim());

beforeEach(() => mockFetch.mockReset());

describe('reading links api', () => {
  it('addresses links by source, and answers with items', async () => {
    mockFetch.mockResolvedValue(reply(200, []));
    await readingLinksApi.forSource('tv', 's1');
    await readingLinksApi.contribute('l/1', { day: '2026-11-02', items: ['2:5'], counted: false });
    await readingLinksApi.complete('l1', { done: true });
    await compassApi.reviewPack();
    expect(sent()).toEqual([
      'GET /api/reading-links?sourceType=tv&sourceId=s1',
      'POST /api/reading-links/l%2F1/contribution {"day":"2026-11-02","items":["2:5"],"counted":false}',
      'POST /api/reading-links/l1/complete {"done":true}',
      'GET /api/compass/review-pack',
    ]);
  });

  it('copes with an older server that answers a season write with nothing', async () => {
    mockFetch.mockResolvedValue(reply(204));
    await expect(shelvesApi.tv.setSeasonWatched('s', 1, [1], true)).resolves.toBeUndefined();
  });
});

describe('announceLinks', () => {
  const event: HabitLinkEvent = { kind: 'habit', linkId: 'l', habitId: 'h', habitName: 'Unwind', day: '2026-11-02', delta: 1, unit: 'episodes', items: ['1:1'], label: 'X' };
  const run = (outcome: LinkOutcome | undefined) => {
    const qc = new QueryClient();
    const invalidate = jest.spyOn(qc, 'invalidateQueries');
    announceLinks(qc, 's', outcome);
    const notices = qc.getQueryData<{ kind: string }[]>(linkKeys.notices('s'));
    qc.clear();
    return { kinds: notices?.map((n) => n.kind), refreshed: invalidate.mock.calls.length > 0 };
  };

  it('refreshes Compass when days changed, with or without a notice', () => {
    expect(run({ applied: [event], suggestions: [] })).toEqual({ kinds: ['applied'], refreshed: true });
    expect(run({ applied: [], suggestions: [], changed: true })).toEqual({ kinds: [], refreshed: true });
  });

  it('only asks for a suggestion, and clears old notices when a server says nothing', () => {
    expect(run({ applied: [], suggestions: [event] })).toEqual({ kinds: ['suggested'], refreshed: false });
    expect(run(undefined)).toEqual({ kinds: [], refreshed: false });
  });
});
