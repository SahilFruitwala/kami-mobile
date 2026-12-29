import { http, seg } from './client';

/** Send to Kindle. Mirrors web `src/lib/api/kindle.ts` (keep in sync). */
export type KindleView = {
  /** Email delivery is set up on this server. */
  enabled: boolean;
  /** The sender the reader must approve in their Amazon account. */
  from: string | null;
  /** The reader's saved Kindle address. */
  email: string | null;
};

/** The server gathers the article's images before it answers, which takes longer than most calls. */
const BUILD_TIMEOUT_MS = 90_000;

const articlePath = (articleId: string) => `/api/kindle/articles/${seg(articleId)}`;

export const kindleApi = {
  get: () => http.get<KindleView>('/api/kindle'),
  save: (email: string) => http.put<KindleView>('/api/kindle', { email }),
  send: (articleId: string) => http.post<{ email: string }>(articlePath(articleId), {}, undefined, BUILD_TIMEOUT_MS),
  /** The article as an EPUB file. */
  epub: (articleId: string) => http.bytes(articlePath(articleId), 'application/epub+zip', BUILD_TIMEOUT_MS),
};
