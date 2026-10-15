import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { extractsApi, type ExtractSourceInput } from '@/lib/api/extracts';
import { serverReady } from '@/lib/server-ready';

export const extractKeys = {
  all: ['extracts'] as const,
  overview: ['extracts', 'overview'] as const,
  results: (id: string) => ['extracts', 'results', id] as const,
};

export const useExtractsOverview = () => useQuery({ queryKey: extractKeys.overview, queryFn: extractsApi.overview, enabled: serverReady });

export const useExtractResults = (id: string, enabled: boolean) =>
  useQuery({ queryKey: extractKeys.results(id), queryFn: () => extractsApi.results(id), enabled: serverReady && enabled });

export function useExtractActions() {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: extractKeys.all });
  return {
    create: useMutation({ mutationFn: (input: ExtractSourceInput) => extractsApi.create(input), onSuccess: refresh, meta: { errorTitle: 'Could not save that extract.' } }),
    update: useMutation({
      mutationFn: (v: { id: string; input: Partial<ExtractSourceInput> }) => extractsApi.update(v.id, v.input),
      onSuccess: refresh,
      meta: { errorTitle: 'Could not update that extract.' },
    }),
    remove: useMutation({ mutationFn: (id: string) => extractsApi.remove(id), onSuccess: refresh, meta: { errorTitle: 'Could not delete that extract.' } }),
    run: useMutation({
      mutationFn: (v: { id: string; fresh?: boolean }) => extractsApi.run(v.id, { fresh: v.fresh }),
      onSettled: refresh,
      meta: { errorTitle: 'The extract run failed.' },
    }),
    accept: useMutation({ mutationFn: (id: string) => extractsApi.accept(id), onSuccess: refresh, meta: { errorTitle: 'Could not accept that result.' } }),
    discard: useMutation({ mutationFn: (id: string) => extractsApi.discard(id), onSuccess: refresh, meta: { errorTitle: 'Could not discard that result.' } }),
  };
}
