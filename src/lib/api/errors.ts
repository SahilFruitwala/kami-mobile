import { ApiError, NetworkError } from './client';

/** "in 3 minutes" / "in a minute" / "later" for a `retry-after` in seconds. */
export function retryWhen(seconds: number | undefined): string {
  if (!seconds || seconds <= 0) return 'in a few minutes';
  if (seconds < 90) return 'in a minute';
  if (seconds < 90 * 60) return `in ${Math.ceil(seconds / 60)} minutes`;
  return `in ${Math.round(seconds / 3600)} hour${Math.round(seconds / 3600) === 1 ? '' : 's'}`;
}

/**
 * The server has no key for this feature (TMDB, Firecrawl, an LLM provider…). The API answers 501/503
 * or names the missing setting in its message.
 */
export function isNotConfigured(err: unknown): boolean {
  if (!(err instanceof ApiError)) return false;
  return err.status === 501 || err.status === 503 || /not (been )?(configured|set up|enabled)|missing .*key/i.test(err.message);
}

/** No answer at all, a rate limit or a server error: the same request may well work later. */
export function isTransient(err: unknown): boolean {
  return err instanceof NetworkError || (err instanceof ApiError && (err.status === 429 || err.status >= 500));
}

/** The server rejected the session. */
export const isAuthError = (err: unknown): boolean => err instanceof ApiError && err.status === 401;

/** React Query retry policy: network blips and 5xx a couple of times; never 4xx (auth, validation, rate limits). */
export const shouldRetryQuery = (failureCount: number, err: unknown): boolean =>
  failureCount < 2 && !(err instanceof ApiError && err.status < 500);

/** One user-facing sentence for any error thrown by the API layer. */
export function describeError(err: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (err instanceof ApiError) {
    if (err.status === 429) return `Too many requests. Try again ${retryWhen(err.retryAfter)}.`;
    if (err.status === 401) return 'Your session expired. Please sign in again.';
    if (isNotConfigured(err)) return "This feature isn't set up on the KAMI server yet.";
    return err.message || fallback;
  }
  if (err instanceof NetworkError) return "Can't reach KAMI. Check your connection and try again.";
  return err instanceof Error && err.message ? err.message : fallback;
}
