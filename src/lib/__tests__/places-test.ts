/** @jest-environment node */
/** Places and Restaurants: wording, filters, Maps links, edits, and what a Google result leaves behind. */
import { http as rest, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

import { setTokenProvider } from '../api/client';
import { lookupApi } from '../api/lookup';
import { shelvesApi } from '../api/shelves';
import type { PlaceDetail, PlaceResult, RestaurantRow } from '../api/types';
import { changedFields } from '../changed-fields';
import { googleMapsPlaceUrl, pickedPlace, placeByline, placeLinks, placeRecord } from '../places';
import { defaultStatus, hasDetail, SHELF_SEGMENTS, SHELF_TABS, statusFilters, statusLabels, statusText, tabFromSegment, toNewShelfItem } from '../shelves';

jest.mock('expo/fetch', () => ({ fetch: (...args: Parameters<typeof fetch>) => globalThis.fetch(...args) }));

const server = setupServer();
beforeAll(() => {
  setTokenProvider(async () => 't');
  server.listen({ onUnhandledRequest: 'error' });
});
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const row: RestaurantRow = {
  id: 'r1',
  listId: 'l1',
  title: 'Dishoom',
  normalizedTitle: 'dishoom',
  notes: 'Black daal',
  link: null,
  imageUrl: null,
  status: 'to_try',
  groupName: null,
  extraMetadata: {},
  addedBy: 'u1',
  createdAt: '2026-01-01T00:00:00.000Z',
  completedAt: null,
  address: null,
  cuisine: 'Indian',
  price: '$$',
  rating: '4.5',
  kind: null,
  latitude: null,
  longitude: null,
};

describe('place shelves', () => {
  it('has both tabs, their web segments and a detail page', () => {
    expect(SHELF_TABS.map((t) => t.label)).toEqual(['Movies', 'Series', 'Books', 'Wishlist', 'Places', 'Restaurants']);
    for (const [tab, segment] of [['place', 'places'], ['restaurant', 'restaurants']] as const) {
      expect(SHELF_SEGMENTS[tab]).toBe(segment);
      expect(tabFromSegment(segment)).toBe(tab);
      expect(tabFromSegment(tab)).toBe(tab);
      expect(hasDetail(tab)).toBe(true);
    }
  });

  it("uses the web's words and filters, opening on what's next", () => {
    for (const tab of ['place', 'restaurant'] as const) {
      expect(statusFilters(tab).map((s) => statusText(tab, s))).toEqual(['Want to go', 'Been', 'Skipped']);
      expect(defaultStatus(tab)).toBe('to_try');
      expect(statusLabels(tab)).toMatchObject({ markDone: 'Mark as been', markTry: 'Want to go again' });
    }
  });

  it('leaves the other shelves as they were', () => {
    expect(statusFilters('movie')).toEqual(['to_try', 'done']);
    expect(statusFilters('wishlist')).toEqual(['to_try', 'done']);
    expect(statusFilters('book')).toEqual(['to_try', 'in_progress', 'done', 'abandoned']);
  });

  it('accepts counts from a server without the new shelves', async () => {
    server.use(rest.get('https://kami.test/api/shelves/counts', () => HttpResponse.json({ movie: 1, tv: 2, book: 3, wishlist: 4 })));
    const counts = await shelvesApi.counts();
    expect(counts.movie).toBe(1);
    expect(counts.place).toBeUndefined();
  });

  it('describes a restaurant by cuisine, price and rating', () => {
    expect(placeByline({ type: 'restaurant', item: row })).toBe('Indian · $$ · 4.5 out of 5');
    expect(placeByline({ type: 'place', item: { ...row, price: null, rating: null } })).toBe('');
  });
});

describe('Maps links', () => {
  it('builds the documented Google Maps URL', () => {
    const url = new URL(googleMapsPlaceUrl('Café & Bar', 'ChIJ_1'));
    expect(url.origin + url.pathname).toBe('https://www.google.com/maps/search/');
    expect(Object.fromEntries(url.searchParams)).toEqual({ api: '1', query: 'Café & Bar', query_place_id: 'ChIJ_1' });
  });

  const links = (over: Partial<PlaceDetail['item']>) => placeLinks({ ...row, ...over });

  it('opens the picked Google place, without repeating it as the reference', () => {
    const over = { link: googleMapsPlaceUrl('old name', 'ChIJ_1'), extraMetadata: { googlePlaceId: 'ChIJ_1' }, address: '1 Street' };
    expect(links(over)).toEqual({ maps: googleMapsPlaceUrl('Dishoom', 'ChIJ_1'), reference: null });
  });

  it('follows the user when they replaced or cleared the Google link', () => {
    const extraMetadata = { googlePlaceId: 'ChIJ_1' };
    expect(links({ extraMetadata })).toEqual({ maps: null, reference: null });
    expect(links({ extraMetadata, link: 'https://dishoom.com/' })).toEqual({ maps: null, reference: 'https://dishoom.com/' });
  });

  it('searches for a typed address', () => {
    const { maps } = links({ address: '7 Boundary St, London' });
    expect(new URL(maps!).searchParams.get('query')).toBe('Dishoom, 7 Boundary St, London');
  });
});

describe('edits send only what changed', () => {
  it('ignores whitespace, sends changes and clears blanks', () => {
    const form = { ...placeRecord(row), title: ' Dishoom ', notes: '', address: ' 7 Boundary St ' };
    expect(changedFields(placeRecord(row), placeRecord(form))).toEqual({ notes: null, address: '7 Boundary St' });
    expect(changedFields(placeRecord(row), placeRecord(row))).toEqual({});
  });

  it('patches the item on its own shelf', async () => {
    let body: unknown;
    server.use(
      rest.patch('https://kami.test/api/shelves/restaurant/r1', async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ id: 'r1', type: 'restaurant' });
      }),
    );
    await shelvesApi.places.update('restaurant', 'r1', { address: null });
    expect(body).toEqual({ address: null });
  });
});

describe('Google Places', () => {
  const result: PlaceResult = {
    placeId: 'ChIJ_1',
    name: 'Dishoom Shoreditch',
    address: '7 Boundary St, London E2 7JE',
    kind: 'Indian restaurant',
    attributions: [{ provider: 'Some Provider', uri: null }],
  };

  it("sends the user's words, the place ID and the link, and nothing else of Google's", async () => {
    let body: unknown;
    server.use(
      rest.get('https://kami.test/api/lookup/places', () => HttpResponse.json([result])),
      rest.post('https://kami.test/api/shelves/restaurant', async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ id: 'r1', listId: 'l1', type: 'restaurant', status: 'done' });
      }),
    );
    const [picked] = await lookupApi.places('dishoom london');
    await shelvesApi.add('restaurant', toNewShelfItem({ ...pickedPlace(' dishoom london ', picked.placeId), notes: '' }, 'done'));
    expect(body).toEqual({
      title: 'dishoom london',
      link: googleMapsPlaceUrl('dishoom london', 'ChIJ_1'),
      metadata: { googlePlaceId: 'ChIJ_1' },
      status: 'done',
    });
  });
});
