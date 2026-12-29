import { http } from './client';
import type { CountryWatch, LookupResult, LookupStatus, PlaceResult } from './types';

export const lookupApi = {
  tmdb: (query: string, kind: 'movie' | 'tv') => http.get<LookupResult[]>('/api/lookup/tmdb', { q: query, kind }),
  books: (query: string) => http.get<LookupResult[]>('/api/lookup/books', { q: query }),
  /** Which optional providers this server has a key for. */
  status: () => http.get<LookupStatus>('/api/lookup/status'),
  /** Google Places text search; every call is billed, so only on submit. */
  places: (query: string) => http.get<PlaceResult[]>('/api/lookup/places', { q: query }),
  link: (url: string) => http.get<LookupResult | null>('/api/lookup/link', { url }),
  watchProvidersBatch: (tmdbIds: string[], kind: 'movie' | 'tv') =>
    http.post<Record<string, CountryWatch[]>>('/api/lookup/watch-providers-batch', { tmdbIds, kind }),
  watchProviders: (tmdbId: string, kind: 'movie' | 'tv') =>
    http.get<CountryWatch[]>('/api/lookup/watch-providers', { tmdbId, kind }),
};
