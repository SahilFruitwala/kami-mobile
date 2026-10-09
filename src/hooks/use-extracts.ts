import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert } from 'react-native';

import { extractsApi, type ExtractSourceInput } from '@/lib/api/extracts';
import { serverReady } from '@/lib/server-ready';
import { describeError } from '@/lib/api/errors';

export const extractKeys = {
  all: ['extracts'] as const,
  overview: ['extracts', 'overview'] as const,
  results: (id: string) => ['extracts', 'results', id] as const,
};

const fail = (fallback: string) => (err: unknown) => Alert.alert(fallback, describeError(err));

export const useExtractsOverview = () => useQuery({ queryKey: extractKeys.overview, queryFn: extractsApi.overview, enabled: serverReady });

export const useExtractResults = (id: string, enabled: boolean) =>
  useQuery({ queryKey: extractKeys.results(id), queryFn: () => extractsApi.results(id), enabled: serverReady && enabled });

export function useExtractActions() {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: extractKeys.all });
  return {
    create: useMutation({ mutationFn: (input: ExtractSourceInput) => extractsApi.create(input), onSuccess: refresh, onError: fail('Could not save that extract.') }),
    update: useMutation({
      mutationFn: (v: { id: string; input: Partial<ExtractSourceInput> }) => extractsApi.update(v.id, v.input),
      onSuccess: refresh,
      onError: fail('Could not update that extract.'),
    }),
    remove: useMutation({ mutationFn: (id: string) => extractsApi.remove(id), onSuccess: refresh, onError: fail('Could not delete that extract.') }),
    run: useMutation({
      mutationFn: (v: { id: string; fresh?: boolean }) => extractsApi.run(v.id, { fresh: v.fresh }),
      onSettled: refresh,
      onError: fail('The extract run failed.'),
    }),
    accept: useMutation({ mutationFn: (id: string) => extractsApi.accept(id), onSuccess: refresh, onError: fail('Could not accept that result.') }),
    discard: useMutation({ mutationFn: (id: string) => extractsApi.discard(id), onSuccess: refresh, onError: fail('Could not discard that result.') }),
  };
}
