import { MutationCache, QueryClient } from '@tanstack/react-query';
import { Alert } from 'react-native';

import { describeError, shouldRetryQuery } from '@/lib/api/errors';

declare module '@tanstack/react-query' {
  interface Register {
    /**
     * `errorTitle`: show a standard alert when the mutation fails. Mutations without it leave
     * error UI to the caller (inline message, toast…) — hooks never show UI themselves.
     */
    mutationMeta: { errorTitle?: string };
  }
}

export const queryClient = new QueryClient({
  mutationCache: new MutationCache({
    onError: (err, _vars, _ctx, mutation) => {
      const title = mutation.meta?.errorTitle;
      if (title) Alert.alert(title, describeError(err));
    },
  }),
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      gcTime: 30 * 60_000,
      retry: shouldRetryQuery,
    },
  },
});
