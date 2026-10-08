import { QueryClient } from '@tanstack/react-query';

import { ApiError } from '@/lib/api/client';

/** Retry network blips and 5xx a couple of times; never retry 4xx (auth, validation, rate limits). */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      gcTime: 30 * 60_000,
      retry: (count, err) => !(err instanceof ApiError && err.status < 500) && count < 2,
    },
  },
});
