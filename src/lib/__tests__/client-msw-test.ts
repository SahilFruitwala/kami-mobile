/** @jest-environment node */
/** The API client against a mocked server: auth header, 401 retry, error text, 404 → null. */
import { http as rest, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

import { ApiError, http, orNull, setTokenProvider } from '../api/client';

// `expo/fetch` is a native module; in Node the global fetch (which MSW intercepts) stands in.
jest.mock('expo/fetch', () => ({ fetch: (...args: Parameters<typeof fetch>) => globalThis.fetch(...args) }));

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe('api client', () => {
  it('sends the bearer token and parses JSON', async () => {
    setTokenProvider(async () => 'tok-1');
    let auth: string | null = null;
    server.use(
      rest.get('https://kami.test/api/ping', ({ request }) => {
        auth = request.headers.get('authorization');
        return HttpResponse.json({ ok: true });
      }),
    );
    await expect(http.get('/api/ping')).resolves.toEqual({ ok: true });
    expect(auth).toBe('Bearer tok-1');
  });

  it('retries a 401 once with a fresh token', async () => {
    const seen: (string | null)[] = [];
    setTokenProvider(async (opts) => (opts?.fresh ? 'fresh' : 'stale'));
    server.use(
      rest.get('https://kami.test/api/me', ({ request }) => {
        seen.push(request.headers.get('authorization'));
        return seen.length === 1 ? HttpResponse.json({ error: 'Unauthorized' }, { status: 401 }) : HttpResponse.json({ id: 'u1' });
      }),
    );
    await expect(http.get('/api/me')).resolves.toEqual({ id: 'u1' });
    expect(seen).toEqual(['Bearer stale', 'Bearer fresh']);
  });

  it("surfaces the server's error text and retry-after", async () => {
    setTokenProvider(async () => 't');
    server.use(rest.post('https://kami.test/api/x', () => HttpResponse.json({ error: 'Slow down.' }, { status: 429, headers: { 'retry-after': '7' } })));
    const err = await http.post('/api/x', {}).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 429, message: 'Slow down.', retryAfter: 7 });
  });

  it('turns a 404 into null with orNull and a 204 into undefined', async () => {
    setTokenProvider(async () => 't');
    server.use(
      rest.get('https://kami.test/api/gone', () => new HttpResponse(null, { status: 404 })),
      rest.delete('https://kami.test/api/item', () => new HttpResponse(null, { status: 204 })),
    );
    await expect(orNull(http.get('/api/gone'))).resolves.toBeNull();
    await expect(http.delete('/api/item')).resolves.toBeUndefined();
  });
});
