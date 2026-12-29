import { parseKindleAddress } from '@/lib/kindle-address';

const mockFetch = jest.fn();
jest.mock('expo/fetch', () => ({ fetch: (...args: unknown[]) => mockFetch(...args) }));

// Ported from the web's tests/kindle.test.mjs.
describe('parseKindleAddress', () => {
  it('accepts Kindle addresses, normalized', () => {
    expect(parseKindleAddress(' Reader_42@Kindle.com ')).toBe('reader_42@kindle.com');
    expect(parseKindleAddress('a.b@free.kindle.com')).toBe('a.b@free.kindle.com');
  });
  it.each(['me@gmail.com', 'me@kindle.com.evil.test', 'me@evilkindle.com', 'me@kindle.com,you@gmail.com', 'me@kindle.com\nbcc:you@gmail.com', ''])(
    'refuses any other recipient: %j',
    (raw) => expect(parseKindleAddress(raw)).toBeNull(),
  );
});

describe('kindle api', () => {
  type Load = <T extends object>(id: string) => T;
  const load: Load = jest.requireActual;
  const reply = (status: number, body: unknown) => ({
    status,
    ok: status < 300,
    headers: { get: () => null },
    json: async () => body,
    arrayBuffer: async () => new Uint8Array([80, 75, 3, 4]).buffer,
  });
  let kindleApi: typeof import('@/lib/api/kindle').kindleApi;

  beforeEach(() => {
    jest.resetModules();
    mockFetch.mockReset();
    process.env.EXPO_PUBLIC_API_URL = 'https://kami.test';
    load<typeof import('@/lib/api/client')>('@/lib/api/client').setTokenProvider(async () => 'tok');
    kindleApi = load<typeof import('@/lib/api/kindle')>('@/lib/api/kindle').kindleApi;
  });

  it('uses the web routes and bodies', async () => {
    mockFetch.mockResolvedValue(reply(200, { email: 'a@kindle.com' }));
    await kindleApi.get();
    await kindleApi.save('a@kindle.com');
    await kindleApi.send('a/b');
    expect(mockFetch.mock.calls.map(([url, init]) => [init.method, url, init.body])).toEqual([
      ['GET', 'https://kami.test/api/kindle', undefined],
      ['PUT', 'https://kami.test/api/kindle', '{"email":"a@kindle.com"}'],
      ['POST', 'https://kami.test/api/kindle/articles/a%2Fb', '{}'],
    ]);
  });

  it('downloads the EPUB as bytes with the session token', async () => {
    mockFetch.mockResolvedValue(reply(200, null));
    expect(Array.from(await kindleApi.epub('x'))).toEqual([80, 75, 3, 4]);
    const [url, init] = mockFetch.mock.calls[0];
    expect([init.method, url]).toEqual(['GET', 'https://kami.test/api/kindle/articles/x']);
    expect(init.headers).toMatchObject({ authorization: 'Bearer tok', accept: 'application/epub+zip' });
  });

  it("passes on the server's reason", async () => {
    mockFetch.mockResolvedValue(reply(409, { error: 'This article has no saved text yet.' }));
    await expect(kindleApi.epub('x')).rejects.toMatchObject({ status: 409, message: 'This article has no saved text yet.' });
  });
});
