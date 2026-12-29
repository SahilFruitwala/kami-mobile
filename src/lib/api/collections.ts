import type { Anchors, Collection } from '@/lib/collections';

import { http, seg } from './client';

/** Mirrors web `src/lib/api/collections.ts` — keep in sync. Every write answers with all of the reader's collections as they now are. */
export type CollectionsResult = { collections: Collection[] };

const at = (id: string) => `/api/collections/${seg(id)}`;

export const collectionsApi = {
  list: () => http.get<CollectionsResult>('/api/collections'),
  create: (collection: { id: string; name: string }) => http.post<CollectionsResult>('/api/collections', collection),
  patch: (id: string, patch: { name?: string; upNext?: boolean }) => http.patch<CollectionsResult>(at(id), patch),
  remove: (id: string) => http.delete<CollectionsResult>(at(id)),
  add: (id: string, input: { articleIds: string[]; after?: Anchors }) =>
    http.post<CollectionsResult & { missing: string[] }>(`${at(id)}/items`, input),
  move: (id: string, articleId: string, after: Anchors) =>
    http.patch<CollectionsResult>(`${at(id)}/items/${seg(articleId)}`, { after }),
  removeArticle: (id: string, articleId: string) => http.delete<CollectionsResult>(`${at(id)}/items/${seg(articleId)}`),
  replaceArticle: (from: string, to: string) => http.post<CollectionsResult>('/api/collections/replace-article', { from, to }),
};
