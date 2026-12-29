import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Alert } from 'react-native';

import { showToast } from '@/components/toast';
import { describeError } from '@/lib/api/errors';
import { ACTIVE_NARRATION, narrationApi, type Refusal } from '@/lib/api/narration';
import { narrationKeys } from '@/lib/narration/keys';
import { dropReplaced, forgetArticle } from '@/lib/narration/player';
import type { NarrationVoiceId } from '@/lib/narration/voices';
import { serverReady } from '@/lib/server-ready';

/** The caller's own narration allowance (never the Deepgram balance). */
export function useAllowance(enabled = true) {
  return useQuery({ queryKey: narrationKeys.allowance(), queryFn: narrationApi.allowance, enabled: enabled && serverReady, staleTime: 30_000 });
}

/** Server state for one article's narration, polled every few seconds while it is being made. */
export function useNarration(articleId: string, enabled: boolean) {
  const client = useQueryClient();
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const key = narrationKeys.article(articleId);

  const query = useQuery({
    queryKey: key,
    queryFn: () => narrationApi.get(articleId),
    enabled: enabled && serverReady,
    refetchInterval: (q) => (q.state.data && ACTIVE_NARRATION.includes(q.state.data.state) ? 3_000 : false),
  });

  /** Create, resume or re-create. With a voice, finished audio in another voice is re-created. */
  const start = useMutation({
    mutationFn: (voice?: NarrationVoiceId) => narrationApi.start(articleId, voice),
    onSuccess: (result) => {
      void client.invalidateQueries({ queryKey: narrationKeys.allowance() });
      if (result.ok) {
        client.setQueryData(key, result.narration);
        dropReplaced(articleId, result.narration);
      } else setRefusal(result.refusal);
    },
    onError: (err) => Alert.alert('Could not create audio', describeError(err)),
  });

  const remove = useMutation({
    mutationFn: () => narrationApi.remove(articleId),
    onSuccess: () => {
      forgetArticle(articleId);
      client.setQueryData(key, null);
      void client.invalidateQueries({ queryKey: narrationKeys.allowance() });
      showToast('Audio deleted');
    },
    onError: (err) => Alert.alert('Could not delete the audio', describeError(err)),
  });

  return { view: enabled ? (query.data ?? null) : null, loading: query.isPending && enabled, error: query.error, start, remove, refusal, clearRefusal: () => setRefusal(null) };
}

export type NarrationHandle = ReturnType<typeof useNarration>;
