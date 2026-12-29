import { http, seg } from './client';
import type { LibraryItem } from './types';

/** Which AI features this account can use (server model configured + the user's `ai` flag). */
export type AiStatus = {
  enabled: boolean;
  /** Server-made audio is set up (independent of the language models). */
  narration: boolean;
};

/** An article's AI summary ("Gist"). Mirrors web `src/lib/api/ai.ts`. */
export type ArticleSummary = {
  tldr: string;
  keyPoints: string[];
  /** Suggested existing folder, or null. */
  folderId: string | null;
  /** Made from only the first part of a piece too long to send whole. */
  clipped: boolean;
  model: string | null;
  createdAt: number;
  /** The article's text changed since this summary was made. */
  stale: boolean;
};

/** A clean-up that has already been saved on the server. */
export type TidyResult = {
  item: LibraryItem;
  originalHtml: string;
  /** A short preview of each block taken out, in order. */
  removed: string[];
};

/** One batch of Auto-organize. `done` is already saved on the server. */
export type OrganizeProgress = {
  enabled: boolean;
  done: { id: string; tags: string[]; folderId: string | null }[];
  /** Ids this batch tried, so the next call can skip them. */
  attempted: string[];
  /** Untagged, unfiled articles still waiting. */
  remaining: number;
};

export const aiApi = {
  status: () => http.get<AiStatus>('/api/ai/status'),
  /** Cached summary, or null when none was made yet. */
  summary: (id: string) => http.get<ArticleSummary | null>(`/api/ai/articles/${seg(id)}/summary`),
  summarize: (id: string) => http.post<ArticleSummary>(`/api/ai/articles/${seg(id)}/summary`),
  /** Strip sponsor blocks, prompts and footers from the saved copy and save it. */
  tidy: (id: string) => http.post<TidyResult>(`/api/ai/articles/${seg(id)}/tidy`),
  /** The copy as saved before the clean-up; 404 when there is none. */
  original: (id: string) => http.get<{ originalHtml: string }>(`/api/ai/articles/${seg(id)}/original`),
  /** Put back the copy as it was before the clean-up. */
  restoreOriginal: (id: string) => http.post<LibraryItem>(`/api/ai/articles/${seg(id)}/restore-original`),
  /** Tag with up to three fixed categories; returns the article's full tag list. */
  /** File the next few untagged, unfiled articles; `exclude` lists ids already tried. */
  organize: (exclude: string[] = []) => http.post<OrganizeProgress>('/api/ai/organize', { exclude }),
  autoTag: (id: string) => http.post<{ tags: string[] }>(`/api/ai/articles/${seg(id)}/autotag`),
};
