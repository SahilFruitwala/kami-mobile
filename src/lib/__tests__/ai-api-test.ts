const mockFetch = jest.fn();
jest.mock('expo/fetch', () => ({ fetch: (...args: unknown[]) => mockFetch(...args) }));

const ok = (body: unknown) => ({ status: 200, ok: true, headers: { get: () => null }, json: async () => body });

beforeEach(() => {
  jest.resetModules();
  mockFetch.mockReset();
  process.env.EXPO_PUBLIC_API_URL = 'https://kami.test';
});

describe('ai api', () => {
  it('addresses the per-article routes with an encoded id', async () => {
    mockFetch.mockResolvedValue(ok(null));
    const { aiApi } = jest.requireActual<typeof import('@/lib/api/ai')>('@/lib/api/ai');
    await aiApi.summary('a/b');
    await aiApi.summarize('x');
    await aiApi.tidy('x');
    await aiApi.original('x');
    await aiApi.restoreOriginal('x');
    await aiApi.autoTag('x');
    const calls = mockFetch.mock.calls.map(([url, init]) => `${init.method} ${url.replace('https://kami.test', '')}`);
    expect(calls).toEqual([
      'GET /api/ai/articles/a%2Fb/summary',
      'POST /api/ai/articles/x/summary',
      'POST /api/ai/articles/x/tidy',
      'GET /api/ai/articles/x/original',
      'POST /api/ai/articles/x/restore-original',
      'POST /api/ai/articles/x/autotag',
    ]);
  });

  it('marks a captured article as fresh so the server tidies it', async () => {
    mockFetch.mockResolvedValue(ok({ id: '1' }));
    const { libraryApi } = jest.requireActual<typeof import('@/lib/api/library')>('@/lib/api/library');
    await libraryApi.items.upsert({ id: '1' } as never);
    expect(mockFetch.mock.calls[0][0]).toBe('https://kami.test/api/library/items?fresh=1');
  });
});
