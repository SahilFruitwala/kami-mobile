import { sharedShelvesApi } from '@/lib/api/shared-shelves';
import { shelvesApi } from '@/lib/api/shelves';

const mockFetch = jest.fn();
jest.mock('expo/fetch', () => ({ fetch: (...args: unknown[]) => mockFetch(...args) }));

const reply = (status: number, body?: unknown) => ({ status, ok: status < 400, headers: { get: () => null }, json: async () => body });
const sent = () => mockFetch.mock.calls.map(([url, init]) => `${init.method} ${new URL(url).pathname}${new URL(url).search} ${init.body ?? ''}`.trim());

beforeEach(() => mockFetch.mockReset());

describe('shared shelves api', () => {
  it('sends what the server takes', async () => {
    mockFetch.mockResolvedValue(reply(200, []));
    await sharedShelvesApi.create({ name: 'Movie night', type: 'movie' });
    await sharedShelvesApi.rename('s/1', 'Films');
    await sharedShelvesApi.removeMember('s1', 'm1');
    await sharedShelvesApi.newCode('s1');
    await sharedShelvesApi.preview('ABC');
    await sharedShelvesApi.join('ABC');
    await sharedShelvesApi.items('s1', { status: 'done', query: 'du', limit: 30, offset: 30 });
    await sharedShelvesApi.add('s1', { title: 'Dune', status: 'to_try' });
    await sharedShelvesApi.duplicates('s1', 'Dune', '438631');
    await sharedShelvesApi.activity('s1', 20);
    expect(sent()).toEqual([
      'POST /api/shared-shelves {"name":"Movie night","type":"movie"}',
      'PATCH /api/shared-shelves/s%2F1 {"name":"Films"}',
      'DELETE /api/shared-shelves/s1/members/m1',
      'POST /api/shared-shelves/s1/code {}',
      'POST /api/shared-shelves/preview {"code":"ABC"}',
      'POST /api/shared-shelves/join {"code":"ABC"}',
      'GET /api/shared-shelves/s1/items?status=done&q=du&limit=30&offset=30',
      'POST /api/shared-shelves/s1/items {"title":"Dune","status":"to_try"}',
      'GET /api/shared-shelves/s1/duplicates?title=Dune&tmdbId=438631',
      'GET /api/shared-shelves/s1/activity?limit=20',
    ]);
  });

  it('leaves, deletes and turns the code off without expecting a body back', async () => {
    mockFetch.mockResolvedValue(reply(204));
    await sharedShelvesApi.leave('s1');
    await sharedShelvesApi.remove('s1');
    await sharedShelvesApi.revokeCode('s1');
    expect(sent()).toEqual(['POST /api/shared-shelves/s1/leave {}', 'DELETE /api/shared-shelves/s1', 'DELETE /api/shared-shelves/s1/code']);
  });

  it('reads an older server, by 404 or by some other answer, as having no shared shelves', async () => {
    mockFetch.mockResolvedValueOnce(reply(404)).mockResolvedValueOnce(reply(200, null));
    await expect(sharedShelvesApi.list()).resolves.toBeNull();
    await expect(sharedShelvesApi.list()).resolves.toBeNull();
  });

  it('reads a shelf you were removed from as gone, but not a server error', async () => {
    mockFetch.mockResolvedValueOnce(reply(404, { error: 'Shelf not found' })).mockResolvedValueOnce(reply(500, { error: 'Oops' }));
    await expect(sharedShelvesApi.get('s1')).resolves.toBeNull();
    await expect(sharedShelvesApi.get('s1')).rejects.toThrow('Oops');
  });

  it("passes on the server's words for a bad or full invite", async () => {
    mockFetch
      .mockResolvedValueOnce(reply(404, { error: "This invite doesn't work. Ask for a new one." }))
      .mockResolvedValueOnce(reply(409, { error: 'This shelf is full: it can have 20 people.' }));
    await expect(sharedShelvesApi.preview('ABC')).rejects.toThrow("This invite doesn't work. Ask for a new one.");
    await expect(sharedShelvesApi.join('ABC')).rejects.toThrow('This shelf is full: it can have 20 people.');
  });
});

describe('ticking an episode', () => {
  it('says which way it should end up', async () => {
    mockFetch.mockResolvedValue(reply(200, { watched: true }));
    await shelvesApi.tv.toggleEpisode('t1', 1, 2, true);
    await shelvesApi.tv.toggleEpisode('t1', 1, 2, false);
    expect(sent()).toEqual([
      'POST /api/shelves/tv/t1/episodes/toggle {"season":1,"number":2,"watched":true}',
      'POST /api/shelves/tv/t1/episodes/toggle {"season":1,"number":2,"watched":false}',
    ]);
  });
});
