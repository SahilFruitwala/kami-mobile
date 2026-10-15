import { ApiError, NetworkError } from '@/lib/api/client';
import { describeError, isAuthError, isNotConfigured, isTransient, retryWhen, shouldRetryQuery } from '@/lib/api/errors';

describe('describeError', () => {
  it('turns 429 into a wait time', () => {
    expect(describeError(new ApiError(429, 'Too many', 300))).toBe('Too many requests. Try again in 5 minutes.');
    expect(describeError(new ApiError(429, 'Too many'))).toBe('Too many requests. Try again in a few minutes.');
  });
  it('explains missing server configuration', () => {
    expect(describeError(new ApiError(503, 'Service unavailable'))).toMatch(/isn't set up/);
    expect(isNotConfigured(new ApiError(400, 'TMDB is not configured'))).toBe(true);
    expect(isNotConfigured(new ApiError(400, 'Bad title'))).toBe(false);
  });
  it('keeps the server message otherwise', () => {
    expect(describeError(new ApiError(400, 'Title is required'))).toBe('Title is required');
  });
  it('words network failures and unknowns', () => {
    expect(describeError(new NetworkError())).toMatch(/Can't reach KAMI/);
    expect(describeError('weird', 'Fallback')).toBe('Fallback');
  });
});

describe('retryWhen', () => {
  it('rounds to human units', () => {
    expect(retryWhen(30)).toBe('in a minute');
    expect(retryWhen(600)).toBe('in 10 minutes');
    expect(retryWhen(3600 * 2)).toBe('in 2 hours');
  });
});

describe('error classification', () => {
  it('treats no answer, rate limits and 5xx as transient', () => {
    expect(isTransient(new NetworkError())).toBe(true);
    expect(isTransient(new ApiError(429, 'Slow down'))).toBe(true);
    expect(isTransient(new ApiError(502, 'Bad gateway'))).toBe(true);
    expect(isTransient(new ApiError(400, 'Bad'))).toBe(false);
    expect(isTransient(new Error('boom'))).toBe(false);
  });
  it('spots a rejected session', () => {
    expect(isAuthError(new ApiError(401, 'Unauthorized'))).toBe(true);
    expect(isAuthError(new ApiError(403, 'Forbidden'))).toBe(false);
  });
  it('retries queries on blips only, at most twice', () => {
    expect(shouldRetryQuery(0, new NetworkError())).toBe(true);
    expect(shouldRetryQuery(1, new ApiError(500, 'x'))).toBe(true);
    expect(shouldRetryQuery(2, new ApiError(500, 'x'))).toBe(false);
    expect(shouldRetryQuery(0, new ApiError(404, 'x'))).toBe(false);
    expect(shouldRetryQuery(0, new ApiError(429, 'x'))).toBe(false);
  });
});
