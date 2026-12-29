import { orNull } from '@/lib/api/client';
import { readingWeekApi, type ReadingWeek } from '@/lib/api/reading-week';
import { countedFromNote, nothingToTell, weekSentence } from '@/lib/week-words';

const mockFetch = jest.fn();
jest.mock('expo/fetch', () => ({ fetch: (...args: unknown[]) => mockFetch(...args) }));

const reply = (status: number, body?: unknown) => ({ status, ok: status < 400, headers: { get: () => null }, json: async () => body });

describe('weekSentence', () => {
  const week = (w: Partial<ReadingWeek>) =>
    weekSentence({
      today: '2026-03-12',
      weekStart: '2026-03-09',
      archived: 0,
      highlights: 0,
      books: 0,
      countedFrom: null,
      ...w,
    });

  it('names only what happened', () => {
    expect(week({ archived: 1 })).toBe('Since Monday you archived 1 article.');
    expect(week({ highlights: 2, books: 1 })).toBe(
      'Since Monday you added 2 highlights and read further in 1 book.',
    );
    expect(week({ archived: 3, highlights: 1, books: 2 })).toBe(
      'Since Monday you archived 3 articles, added 1 highlight, and read further in 2 books.',
    );
  });

  it('is gentle about a week with nothing in it', () => {
    expect(week({})).toBe('A quiet week so far.');
    expect(week({ today: '2026-03-09' })).toBe('A new week is just beginning.');
    expect(week({ countedFrom: '2026-03-11' })).toBe('Nothing here yet.');
  });

  it("says since when, in the reader's own week", () => {
    expect(week({ books: 1, today: '2026-03-09' })).toBe('Today you read further in 1 book.');
    expect(week({ books: 1, weekStart: '2026-03-08' })).toMatch(/^Since Sunday/);
  });

  it('says when counting began', () =>
    expect(countedFromNote('2026-03-11')).toMatch(/from Wednesday/));
});

describe('nothingToTell', () => {
  it('is only true of a week with no counts at all', () => {
    const none: ReadingWeek = { today: '2026-03-12', weekStart: '2026-03-09', archived: 0, highlights: 0, books: 0, countedFrom: null };
    expect(nothingToTell(none)).toBe(true);
    expect(nothingToTell({ ...none, books: 1 })).toBe(false);
  });
});

it('names days in UTC, not in the zone of the device', () => {
  const format = jest.spyOn(Date.prototype, 'toLocaleDateString');
  countedFromNote('2026-03-11');
  expect(format).toHaveBeenCalledWith('en', expect.objectContaining({ timeZone: 'UTC' }));
  format.mockRestore();
});

describe('reading week api', () => {
  beforeEach(() => mockFetch.mockReset());

  it('sends the time zone', async () => {
    const week = { today: '2026-03-12', weekStart: '2026-03-09', archived: 1, highlights: 0, books: 0, countedFrom: null };
    mockFetch.mockResolvedValue(reply(200, week));
    await expect(readingWeekApi.get('America/New_York')).resolves.toEqual(week);
    const [url, init] = mockFetch.mock.calls[0];
    expect(init.method).toBe('GET');
    expect(new URL(url).pathname).toBe('/api/reading-week');
    expect(new URL(url).searchParams.get('timezone')).toBe('America/New_York');
  });

  it('is null on a server without it', async () => {
    mockFetch.mockResolvedValue(reply(404, { error: 'Not found' }));
    await expect(orNull(readingWeekApi.get('UTC'))).resolves.toBeNull();
  });
});
