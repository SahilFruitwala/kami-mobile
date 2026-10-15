const mockFetch = jest.fn();
jest.mock('expo/fetch', () => ({ fetch: (...args: unknown[]) => mockFetch(...args) }));

type Stream = typeof import('@/lib/trip-chat');

/** A fetch Response whose body yields the given SSE text in pieces. */
function sse(pieces: string[]) {
  const enc = new TextEncoder();
  let i = 0;
  return {
    ok: true,
    status: 200,
    headers: { get: () => null },
    body: { getReader: () => ({ read: async () => (i < pieces.length ? { done: false, value: enc.encode(pieces[i++]) } : { done: true, value: undefined }) }) },
  };
}

const ev = (o: unknown) => `data: ${JSON.stringify(o)}\n\n`;

let stream: Stream;
beforeEach(() => {
  jest.resetModules();
  mockFetch.mockReset();
  process.env.EXPO_PUBLIC_API_URL = 'https://kami.test';
  stream = jest.requireActual<Stream>('@/lib/trip-chat');
});

describe('streamUiMessage', () => {
  it('assembles text split across network chunks and keeps Ask sources from metadata', async () => {
    const body = [
      ev({ type: 'start', messageId: 'm1', messageMetadata: { sources: [{ n: 1, articleId: 'a', title: 'A', kind: 'article' }] } }),
      ev({ type: 'text-start', id: 't' }),
      ev({ type: 'text-delta', id: 't', delta: 'Hello ' }),
    ].join('');
    const tail = ev({ type: 'text-delta', id: 't', delta: 'world' }) + ev({ type: 'finish' }) + 'data: [DONE]\n\n';
    // Split the second batch mid-event to exercise buffering.
    mockFetch.mockResolvedValue(sse([body, tail.slice(0, 10), tail.slice(10)]));
    const updates: string[] = [];
    const reply = await stream.streamUiMessage(
      '/api/ai/ask',
      { messages: [{ role: 'user', parts: [{ type: 'text', text: 'hi' }] }] },
      (m) => updates.push(m.parts.map((p) => p.text ?? '').join('')),
      new AbortController().signal,
    );
    expect(mockFetch.mock.calls[0][0]).toBe('https://kami.test/api/ai/ask');
    expect(JSON.parse(mockFetch.mock.calls[0][1].body).messages[0].parts[0].text).toBe('hi');
    expect(reply.id).toBe('m1');
    expect(reply.parts[0].text).toBe('Hello world');
    expect((reply.metadata as { sources: unknown[] }).sources).toHaveLength(1);
    expect(updates.at(-1)).toBe('Hello world');
  });

  it('surfaces a stream error chunk', async () => {
    mockFetch.mockResolvedValue(sse([ev({ type: 'error', errorText: 'Model unavailable' })]));
    await expect(stream.streamUiMessage('/x', {}, () => {}, new AbortController().signal)).rejects.toThrow('Model unavailable');
  });

  it('turns an HTTP error into an ApiError with retry-after', async () => {
    mockFetch.mockResolvedValue({ ok: false, status: 429, headers: { get: (k: string) => (k === 'retry-after' ? '120' : null) }, json: async () => ({ error: 'Slow down' }) });
    await expect(stream.streamUiMessage('/x', {}, () => {}, new AbortController().signal)).rejects.toMatchObject({ status: 429, message: 'Slow down', retryAfter: 120 });
  });
});
