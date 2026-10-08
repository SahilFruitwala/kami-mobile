import { http } from './client';
import type { ExtractOutcome } from './types';

/** Article extraction — results are not saved; persist via `libraryApi.items.upsert`. */
export const articlesApi = {
  extract: (url: string) => http.post<ExtractOutcome>('/api/articles/extract', { url }),
  /** Link-only stub — no fetch; extract later. */
  link: (url: string, title?: string) => http.post<ExtractOutcome>('/api/articles/link', { url, title }),
};
