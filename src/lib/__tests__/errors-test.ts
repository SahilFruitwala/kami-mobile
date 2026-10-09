import { ApiError, NetworkError } from '@/lib/api/client';
import { describeError, isNotConfigured, retryWhen } from '@/lib/api/errors';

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
