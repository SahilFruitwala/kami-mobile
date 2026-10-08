import { http } from './client';
import type { CountryWatch, LookupResult } from './types';

export const lookupApi = {
  tmdb: (query: string, kind: 'movie' | 'tv') => http.get<LookupResult[]>('/api/lookup/tmdb', { q: query, kind }),
  books: (query: string) => http.get<LookupResult[]>('/api/lookup/books', { q: query }),
  link: (url: string) => http.get<LookupResult | null>('/api/lookup/link', { url }),
  watchProviders: (tmdbId: string, kind: 'movie' | 'tv') =>
    http.get<CountryWatch[]>('/api/lookup/watch-providers', { tmdbId, kind }),
};
