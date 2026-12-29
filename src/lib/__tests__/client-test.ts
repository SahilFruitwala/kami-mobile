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

  it('keeps articles away from AI services until the user agrees', async () => {
    mockFetch.mockResolvedValue(response(200, {}));
    await client.http.post('/api/library/save', {});
    expect(mockFetch.mock.calls[0][1].headers['x-kami-ai']).toBe('off');

    let agreed = true;
    client.setAiConsentProvider(() => agreed);
    await client.http.post('/api/library/save', {});
    expect(mockFetch.mock.calls[1][1].headers).not.toHaveProperty('x-kami-ai');

    agreed = false;
    await client.http.post('/api/library/save', {});
    expect(mockFetch.mock.calls[2][1].headers['x-kami-ai']).toBe('off');
  });

  it('deletes the account', async () => {
    mockFetch.mockResolvedValue(response(204, null));
    await expect(client.deleteAccount()).resolves.toBeUndefined();
    const [url, init] = mockFetch.mock.calls[0];
    expect([init.method, url]).toEqual(['DELETE', 'https://kami.test/api/account']);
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

  it('lets the caller cancel any method and detaches from its signal afterwards', async () => {
    const caller = new AbortController();
    const remove = jest.spyOn(caller.signal, 'removeEventListener');
    mockFetch.mockResolvedValue(response(200, { ok: true }));
    await client.http.patch('/api/p', { a: 1 }, caller.signal);
    const { signal } = mockFetch.mock.calls[0][1];
    expect(signal.aborted).toBe(false);
    expect(remove).toHaveBeenCalledWith('abort', expect.any(Function));


    // Cancelling while the request is in flight aborts the fetch and surfaces as NetworkError.
    const live = new AbortController();
    mockFetch.mockImplementationOnce(
      (_url: string, init: { signal: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          if (init.signal.aborted) reject(new Error('aborted'));
          init.signal.addEventListener('abort', () => reject(new Error('aborted')));
        }),
    );
    const pending = client.http.post('/api/p', {}, live.signal);
    live.abort();
    await expect(pending).rejects.toBeInstanceOf(client.NetworkError);
  });

  it('streams with the same auth and error handling', async () => {
    client.setTokenProvider(async () => 'tok');
    const res = { ...response(200, null), body: { getReader: () => null } };
    mockFetch.mockResolvedValueOnce(res);
    await expect(client.http.stream('/api/s', { q: 1 }, new AbortController().signal)).resolves.toBe(res);
    const [, init] = mockFetch.mock.calls[0];
    expect(init.headers.accept).toBe('text/event-stream');
    expect(init.headers.authorization).toBe('Bearer tok');

    mockFetch.mockResolvedValueOnce(response(429, { error: 'Slow down' }, { 'retry-after': '60' }));
    await expect(client.http.stream('/api/s', {}, new AbortController().signal)).rejects.toMatchObject({ status: 429, retryAfter: 60 });
  });
});
