import { useCallback, useEffect, useRef, useState } from 'react';

import { fetchBody } from '@/lib/library-actions';

/** Fetch the article text for a link-only save once, with a manual retry. */
export function useBodyFetch(id: string, missing: boolean) {
  const [state, setState] = useState<'idle' | 'loading' | 'failed'>('idle');
  const [error, setError] = useState<string | null>(null);
  const tried = useRef(false);

  const load = useCallback(() => {
    setState('loading');
    void fetchBody(id).then((err) => {
      setError(err);
      setState(err ? 'failed' : 'idle');
    });
  }, [id]);

  useEffect(() => {
    if (!missing || tried.current) return;
    tried.current = true;
    load();
  }, [missing, load]);

  return { state, error, retry: load };
}
