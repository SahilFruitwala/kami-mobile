const mockFetch = jest.fn();
jest.mock('expo/fetch', () => ({ fetch: (...args: unknown[]) => mockFetch(...args) }));

type Client = typeof import('@/lib/api/client');

function response(status: number, body: unknown, headers: Record<string, string> = {}) {
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: { get: (k: string) => headers[k.toLowerCase()] ?? null },
    json: async () => body,
  };
}

let client: Client;
beforeEach(() => {
  jest.resetModules();
  mockFetch.mockReset();
  process.env.EXPO_PUBLIC_API_URL = 'https://kami.test/';
  client = jest.requireActual<Client>('@/lib/api/client');
});

describe('api client', () => {
  it('sends the bearer token and JSON body', async () => {
    client.setTokenProvider(async () => 'tok');
    mockFetch.mockResolvedValue(response(200, { ok: true }));
    await client.http.post('/api/x', { a: 1 });
    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe('https://kami.test/api/x');
    expect(init.headers.authorization).toBe('Bearer tok');
    expect(init.headers['content-type']).toBe('application/json');
    expect(init.body).toBe('{"a":1}');
  });

  it('drops empty query values', async () => {
    mockFetch.mockResolvedValue(response(200, []));
    await client.http.get('/api/y', { a: 1, b: undefined, c: null, d: 'x y' });
    expect(mockFetch.mock.calls[0][0]).toBe('https://kami.test/api/y?a=1&d=x+y');
  });

  it('retries a 401 once with a fresh token, then reports it', async () => {
    const tokens = jest.fn(async (opts?: { fresh?: boolean }) => (opts?.fresh ? 'fresh' : 'stale'));
    const onUnauthorized = jest.fn();
    client.setTokenProvider(tokens);
    client.setUnauthorizedHandler(onUnauthorized);
    mockFetch.mockResolvedValue(response(401, { error: 'Unauthorized' }));
    await expect(client.http.get('/api/z')).rejects.toMatchObject({ status: 401, message: 'Unauthorized' });
    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(mockFetch.mock.calls[1][1].headers.authorization).toBe('Bearer fresh');
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it('carries retry-after on 429', async () => {
    mockFetch.mockResolvedValue(response(429, { error: 'Slow down' }, { 'retry-after': '120' }));
    await expect(client.http.get('/api/z')).rejects.toMatchObject({ status: 429, retryAfter: 120, message: 'Slow down' });
  });

  it('maps fetch failures to NetworkError and 404 to null with orNull', async () => {
    mockFetch.mockRejectedValueOnce(new TypeError('offline'));
    await expect(client.http.get('/api/z')).rejects.toBeInstanceOf(client.NetworkError);
    mockFetch.mockResolvedValueOnce(response(404, { error: 'Not found' }));
    await expect(client.orNull(client.http.get('/api/z'))).resolves.toBeNull();
  });

  it('resolves 204 to undefined', async () => {
    mockFetch.mockResolvedValue(response(204, null));
    await expect(client.http.delete('/api/z')).resolves.toBeUndefined();
  });
});
