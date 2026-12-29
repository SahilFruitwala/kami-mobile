import { fetch } from 'expo/fetch';

/**
 * Typed fetch client for the KAMI web API (`/api/*`).
 *
 * - Sends `Authorization: Bearer <Clerk session JWT>` (token comes from `setTokenProvider`).
 * - JSON in, JSON out; a 204 resolves to `undefined`.
 * - Non-2xx throws `ApiError` whose `message` is the server's user-facing `{ error }` text.
 *   The 401 message is the stable string "Unauthorized".
 * - Sends `x-kami-ai: off` until the user agrees to AI features, so the server keeps their articles
 *   away from AI services in everything it does for the request (background clean-up included).
 */

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    /** Seconds to wait before retrying (429). */
    readonly retryAfter?: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export const isApiError = (err: unknown, status?: number): err is ApiError =>
  err instanceof ApiError && (status === undefined || err.status === status);

/** Network failure / timeout (no HTTP response). */
export class NetworkError extends Error {
  constructor(message = 'Network error') {
    super(message);
    this.name = 'NetworkError';
  }
}

type QueryValue = string | number | boolean | null | undefined;
export type Query = Record<string, QueryValue>;

/** `fresh` asks for a newly minted token instead of the cached one (used after a 401). */
type TokenProvider = (opts?: { fresh?: boolean }) => Promise<string | null>;
let getToken: TokenProvider = async () => null;
let onUnauthorized: (() => void) | null = null;

export function setTokenProvider(fn: TokenProvider) {
  getToken = fn;
}
/** Fails closed: without an answer, nothing may go to an AI service. */
let aiAllowed: () => boolean = () => false;
export function setAiConsentProvider(fn: () => boolean) {
  aiAllowed = fn;
}
export function setUnauthorizedHandler(fn: (() => void) | null) {
  onUnauthorized = fn;
}

export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? '').replace(/\/+$/, '');

const TIMEOUT_MS = 15_000;
/** For imports: a request can carry megabytes, or hundreds of rows the server works through one by one. */
export const IMPORT_TIMEOUT_MS = 120_000;

function buildUrl(path: string, query?: Query): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value === undefined || value === null) continue;
    params.set(key, String(value));
  }
  const qs = params.toString();
  return `${API_URL}${path}${qs ? `?${qs}` : ''}`;
}

export async function authHeaders(extra?: Record<string, string>, opts?: { fresh?: boolean }): Promise<Record<string, string>> {
  const token = await getToken(opts);
  return { accept: 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...(aiAllowed() ? {} : { 'x-kami-ai': 'off' }), ...extra };
}

type SendOptions = {
  query?: Query;
  body?: unknown;
  signal?: AbortSignal;
  accept?: string;
  /** Abort if no response has arrived by then; 0 = no limit (streams manage their own idle timeout). */
  timeoutMs?: number;
};

/** The server's user-facing `{ error }` text, or a generic line. */
async function errorFrom(res: Awaited<ReturnType<typeof fetch>>): Promise<ApiError> {
  const payload: unknown = await res.json().catch(() => null);
  const message =
    payload && typeof payload === 'object' && 'error' in payload && typeof payload.error === 'string'
      ? payload.error
      : `Request failed (${res.status}).`;
  const retryAfter = Number(res.headers.get('retry-after')) || undefined;
  return new ApiError(res.status, message, retryAfter);
}

/**
 * Fetch with auth, timeout and caller cancellation. Resolves with any 2xx response; retries a 401
 * once with a fresh token; otherwise throws `ApiError` (non-2xx) or `NetworkError` (no response).
 */
async function send(method: string, path: string, opts: SendOptions, retried = false): Promise<Awaited<ReturnType<typeof fetch>>> {
  if (!API_URL) throw new Error('EXPO_PUBLIC_API_URL is not set');
  const hasBody = opts.body !== undefined;
  const controller = new AbortController();
  const abort = () => controller.abort();
  const timeoutMs = opts.timeoutMs ?? TIMEOUT_MS;
  const timer = timeoutMs > 0 ? setTimeout(abort, timeoutMs) : undefined;
  if (opts.signal?.aborted) abort();
  else opts.signal?.addEventListener('abort', abort);

  let res: Awaited<ReturnType<typeof fetch>>;
  try {
    const headers = await authHeaders(
      { ...(opts.accept ? { accept: opts.accept } : {}), ...(hasBody ? { 'content-type': 'application/json' } : {}) },
      { fresh: retried },
    );
    res = await fetch(buildUrl(path, opts.query), {
      method,
      headers,
      body: hasBody ? JSON.stringify(opts.body) : undefined,
      signal: controller.signal,
    });
  } catch {
    throw new NetworkError();
  } finally {
    clearTimeout(timer);
    // Streams keep the link so the caller can still cancel while the body is read.
    if (timeoutMs > 0) opts.signal?.removeEventListener('abort', abort);
  }

  if (res.ok) return res;
  // The cached token may have expired in flight: retry once with a freshly minted one.
  if (res.status === 401 && !retried) return send(method, path, opts, true);
  if (res.status === 401) onUnauthorized?.();
  throw await errorFrom(res);
}

async function request<T>(method: string, path: string, opts: SendOptions = {}): Promise<T> {
  const res = await send(method, path, opts);
  if (res.status === 204) return undefined as T;
  return (await res.json().catch(() => null)) as T;
}

/** Encode one dynamic path segment. */
export const seg = (value: string | number) => encodeURIComponent(String(value));

export const http = {
  get: <T>(path: string, query?: Query, signal?: AbortSignal) => request<T>('GET', path, { query, signal }),
  /** `timeoutMs` for the few calls that outlast the default. */
  post: <T>(path: string, body: unknown = {}, signal?: AbortSignal, timeoutMs?: number) => request<T>('POST', path, { body, signal, timeoutMs }),
  put: <T>(path: string, body: unknown = {}, signal?: AbortSignal) => request<T>('PUT', path, { body, signal }),
  patch: <T>(path: string, body: unknown = {}, signal?: AbortSignal) => request<T>('PATCH', path, { body, signal }),
  delete: <T>(path: string, signal?: AbortSignal) => request<T>('DELETE', path, { signal }),
  /** GET a file into memory. Same auth, 401 retry and error mapping as every other call. */
  bytes: async (path: string, accept: string, timeoutMs?: number): Promise<Uint8Array> => {
    const res = await send('GET', path, { accept, timeoutMs });
    try {
      return new Uint8Array(await res.arrayBuffer());
    } catch {
      throw new NetworkError(); // the connection dropped part-way
    }
  },
  /**
   * POST and hand back the open response for the caller to read (server-sent events). Same auth,
   * 401 retry and error mapping as every other call; no timeout — cancel through `signal`.
   */
  stream: (path: string, body: unknown, signal: AbortSignal) =>
    send('POST', path, { body, signal, accept: 'text/event-stream', timeoutMs: 0 }),
};

/** Deleting an account clears out storage and the sign-in service too, which can outlast the default. */
const ACCOUNT_TIMEOUT_MS = 60_000;

/** Delete the account and everything the server keeps for it. For good. */
export const deleteAccount = () => request<void>('DELETE', '/api/account', { timeoutMs: ACCOUNT_TIMEOUT_MS });

/** Resolve a 404 to `null` (missing and not-yours look the same). */
export async function orNull<T>(promise: Promise<T>): Promise<T | null> {
  try {
    return await promise;
  } catch (err) {
    if (isApiError(err, 404)) return null;
    throw err;
  }
}
