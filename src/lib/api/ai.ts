import { http, seg } from './client';
import type { LookupResult } from './types';

/**
 * The web app's AI endpoints (web `src/lib/api/ai.ts`). Every feature needs a provider key on the
 * server; `status()` says which ones this server can run.
 */

/** Which AI features this server can run. */
export type AiStatus = { enabled: boolean; semanticSearch: boolean };

/** An article's AI summary and organisation suggestions. */
export type ArticleSummary = {
  tldr: string;
  keyPoints: string[];
  /** Suggested tags the article doesn't have yet. */
  tags: string[];
  /** Suggested existing folder, or null. */
  folderId: string | null;
  model: string | null;
  createdAt: number;
  /** The article's text changed since this summary was made. */
  stale: boolean;
};

/** One auto-organise batch: what was filed, and how many untouched articles remain. */
export type OrganizeProgress = {
  enabled: boolean;
  done: { id: string; tags: string[]; folderId: string | null }[];
  /** Every article this batch looked at, filed or not; send back as `exclude`. */
  attempted: string[];
  remaining: number;
};

/** Where a library search hit or an Ask citation comes from. */
export type LibrarySource = { kind: 'article' | 'highlights'; articleId: string; title: string; subtitle?: string };
export type LibraryHit = LibrarySource & { snippet: string; score: number };
/** `semantic` is false when results come from keyword search (no embeddings on the server). */
export type LibrarySearch = { semantic: boolean; hits: LibraryHit[] };
export type IndexProgress = { enabled: boolean; indexed: number; remaining: number };
/** Metadata on an Ask reply: the numbered sources it may cite. */
export type AskMetadata = { sources?: (LibrarySource & { n: number })[] };

/** A highlight sent to the vault helpers; results refer back to `id`. */
export type VaultSlipInput = { id: string; text: string; note: string; title: string; author: string };
export type VaultThemes = {
  themes: { title: string; insight: string; slipIds: string[] }[];
  connections: { insight: string; slipIds: string[] }[];
  questions: string[];
};
export type VaultFlashcard = { front: string; back: string; slipId: string };

/** "Your week in reading". */
export type WeeklyRecap = {
  /** Range covered (YYYY-MM-DD, UTC). */
  from: string;
  to: string;
  stats: { saved: number; finished: number; highlights: number };
  recap: string;
  themes: string[];
  standout: { text: string; articleId: string; title: string } | null;
  prompt: string;
  nextRead: { articleId: string; title: string; reason: string } | null;
  model: string | null;
  createdAt: number;
};

/** A tidied copy of an article (not saved until the reader applies it). */
export type TidyResult = { contentHtml: string; removed: string[] };

export type FeedDigest = {
  feedId: string | null;
  entryCount: number;
  overview: string;
  picks: { entryId: string; title: string; feedTitle: string; why: string }[];
  topics: { title: string; summary: string; entries: { entryId: string; title: string }[] }[];
  /** Entries the model judged safe to skip. */
  skipIds: string[];
  model: string | null;
  createdAt: number;
};

export type EntrySummary = { tldr: string; keyPoints: string[] };

/** A suggested movie, show or book, matched to TMDB / Open Library when possible. */
export type ShelfRec = { title: string; subtitle: string | null; why: string; match: LookupResult | null };

export const aiApi = {
  status: () => http.get<AiStatus>('/api/ai/status'),

  /** Search the library by meaning (keywords when semantic search is off). */
  search: (q: string, signal?: AbortSignal) => http.get<LibrarySearch>('/api/ai/search', { q }, signal),
  /** Embed the next batch of new or changed items for semantic search. */
  index: () => http.post<IndexProgress>('/api/ai/embed'),
  /** Streaming "Ask your library" endpoint. */
  askUrl: '/api/ai/ask',

  /** Cached summary, or null when none was made yet. */
  summary: (articleId: string) => http.get<ArticleSummary | null>(`/api/ai/articles/${seg(articleId)}/summary`),
  /** Generate (or regenerate) and cache the summary. */
  summarize: (articleId: string) => http.post<ArticleSummary>(`/api/ai/articles/${seg(articleId)}/summary`),
  /** Streaming chat endpoint for an article. */
  articleChatUrl: (articleId: string) => `/api/ai/articles/${seg(articleId)}/chat`,
  /** Tag an article with up to three fixed categories (saved on the server); returns its tags. */
  autoTag: (articleId: string) => http.post<{ tags: string[] }>(`/api/ai/articles/${seg(articleId)}/autotag`),
  /** Strip sponsor blocks, prompts and footers from a saved copy (returns HTML, saves nothing). */
  tidy: (articleId: string) => http.post<TidyResult>(`/api/ai/articles/${seg(articleId)}/tidy`),

  vaultThemes: (slips: VaultSlipInput[]) => http.post<VaultThemes>('/api/ai/vault/themes', { slips }),
  vaultFlashcards: (slips: VaultSlipInput[]) => http.post<{ cards: VaultFlashcard[] }>('/api/ai/vault/flashcards', { slips }),
  /** A draft margin note for one highlight. */
  draftNote: (articleId: string, text: string) => http.post<{ note: string }>('/api/ai/vault/note', { articleId, text }),

  /** The latest weekly recap, or null. */
  weeklyRecap: () => http.get<WeeklyRecap | null>('/api/ai/recap'),
  makeWeeklyRecap: () => http.post<WeeklyRecap>('/api/ai/recap'),

  feedDigest: (feedId: string | null) => http.get<FeedDigest | null>('/api/ai/feeds/digest', { feedId: feedId ?? undefined }),
  makeFeedDigest: (feedId: string | null) => http.post<FeedDigest>('/api/ai/feeds/digest', { feedId: feedId ?? undefined }),
  /** A short summary of one feed entry (cached on the server). */
  entrySummary: (entryId: string) => http.post<EntrySummary>(`/api/ai/feeds/entries/${seg(entryId)}/summary`),

  /** Suggestions for a movie, TV or book shelf. */
  recommend: (type: 'movie' | 'tv' | 'book') => http.post<{ recs: ShelfRec[] }>('/api/ai/shelves/recommend', { type }),

  /** File the next few untagged, unfiled articles; `exclude` lists ids already tried. */
  organize: (exclude: string[] = []) => http.post<OrganizeProgress>('/api/ai/organize', { exclude }),
};
