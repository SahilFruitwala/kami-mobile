import { fetch } from 'expo/fetch';

/**
 * Typed fetch client for the KAMI web API (`/api/*`).
 *
 * - Sends `Authorization: Bearer <Clerk session JWT>` (token comes from `setTokenProvider`).
 * - JSON in, JSON out; a 204 resolves to `undefined`.
 * - Non-2xx throws `ApiError` whose `message` is the server's user-facing `{ error }` text.
 *   The 401 message is the stable string "Unauthorized".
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
export function setUnauthorizedHandler(fn: (() => void) | null) {
  onUnauthorized = fn;
}

export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? '').replace(/\/+$/, '');

const TIMEOUT_MS = 15_000;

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
  return { accept: 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...extra };
}

async function request<T>(method: string, path: string, opts: { query?: Query; body?: unknown; signal?: AbortSignal } = {}, retried = false): Promise<T> {
  if (!API_URL) throw new Error('EXPO_PUBLIC_API_URL is not set');
  const hasBody = opts.body !== undefined;
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), TIMEOUT_MS);
  opts.signal?.addEventListener('abort', () => timeout.abort());

  let res: Awaited<ReturnType<typeof fetch>>;
  try {
    res = await fetch(buildUrl(path, opts.query), {
      method,
      headers: await authHeaders(hasBody ? { 'content-type': 'application/json' } : undefined, { fresh: retried }),
      body: hasBody ? JSON.stringify(opts.body) : undefined,
      signal: timeout.signal,
    });
  } catch {
    throw new NetworkError();
  } finally {
    clearTimeout(timer);
  }

  if (res.status === 204) return undefined as T;
  // The cached token may have expired in flight: retry once with a freshly minted one.
  if (res.status === 401 && !retried) return request<T>(method, path, opts, true);

  const payload: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const message =
      payload && typeof payload === 'object' && 'error' in payload && typeof payload.error === 'string'
        ? payload.error
        : `Request failed (${res.status}).`;
    if (res.status === 401) onUnauthorized?.();
    const retryAfter = Number(res.headers.get('retry-after')) || undefined;
    throw new ApiError(res.status, message, retryAfter);
  }
  return payload as T;
}

/** Encode one dynamic path segment. */
export const seg = (value: string | number) => encodeURIComponent(String(value));

export const http = {
  get: <T>(path: string, query?: Query, signal?: AbortSignal) => request<T>('GET', path, { query, signal }),
  post: <T>(path: string, body: unknown = {}) => request<T>('POST', path, { body }),
  put: <T>(path: string, body: unknown = {}) => request<T>('PUT', path, { body }),
  patch: <T>(path: string, body: unknown = {}) => request<T>('PATCH', path, { body }),
  delete: <T>(path: string) => request<T>('DELETE', path),
};

/** Resolve a 404 to `null` (missing and not-yours look the same). */
export async function orNull<T>(promise: Promise<T>): Promise<T | null> {
  try {
    return await promise;
  } catch (err) {
    if (isApiError(err, 404)) return null;
    throw err;
  }
}
