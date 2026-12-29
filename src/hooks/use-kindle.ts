import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert } from 'react-native';

import { showToast } from '@/components/toast';
import { isApiError } from '@/lib/api/client';
import { kindleApi } from '@/lib/api/kindle';
import { describeExportError } from '@/lib/article-export';
import { serverReady } from '@/lib/server-ready';

export const kindleKeys = { all: ['kindle'] as const };

/** Whether Send to Kindle is set up, and the reader's saved address. `unsupported`: the server predates it. */
export function useKindle() {
  const query = useQuery({ queryKey: kindleKeys.all, queryFn: kindleApi.get, enabled: serverReady, staleTime: 5 * 60_000 });
  return { ...query, unsupported: isApiError(query.error, 404) };
}

export function useSaveKindle() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: kindleApi.save,
    onSuccess: (view) => client.setQueryData(kindleKeys.all, view),
  });
}

/** Email one article to the reader's Kindle. Reports the result itself, even after its screen has closed. */
export function useSendToKindle(articleId: string) {
  return useMutation({
    mutationFn: () => kindleApi.send(articleId),
    onSuccess: (result) => showToast(`Sent to ${result.email}`),
    onError: (err) => Alert.alert('Could not send to your Kindle', describeExportError(err)),
  });
}
