import { storage } from './storage';
import { Appearance } from 'react-native';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import type { HighlightColor, PaperTone } from '@/constants/theme';
import { seed } from './seed';
import type { Article, Db, FeedEntry, Feed, Highlight, ShelfItem } from './types';

export type ThemePref = 'system' | 'light' | 'dark';
export type LibraryFilter = 'inbox' | 'archive' | 'favorites';

export type Prefs = {
  theme: ThemePref;
  paper: PaperTone;
  serif: boolean;
  fontSize: number;
  lineHeight: number;
};

type Actions = {
  // Capture
  saveUrl: (url: string) => Article | null;
  // Library
  patchArticle: (id: string, patch: Partial<Article>) => void;
  deleteArticle: (id: string) => void;
  bulk: (ids: string[], op: 'archive' | 'unarchive' | 'delete' | 'favorite') => void;
  // Highlights
  addHighlight: (h: Omit<Highlight, 'id' | 'createdAt'>) => void;
  patchHighlight: (id: string, patch: Partial<Highlight>) => void;
  deleteHighlight: (id: string) => void;
  // Feeds
  addFeed: (url: string) => void;
  markEntry: (id: string, read: boolean) => void;
  markAllRead: () => void;
  saveEntry: (id: string) => void;
  // Shelves
  addShelfItem: (item: Omit<ShelfItem, 'id'>) => void;
  patchShelfItem: (id: string, patch: Partial<ShelfItem>) => void;
  deleteShelfItem: (id: string) => void;
  // Prefs / settings
  setPrefs: (patch: Partial<Prefs>) => void;
  resetData: () => void;
};

type State = Db & { prefs: Prefs } & Actions;

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

export function normalizeUrl(raw: string): URL | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
    return u.hostname.includes('.') ? u : null;
  } catch {
    return null;
  }
}

export function applyTheme(pref: ThemePref) {
  Appearance.setColorScheme(pref === 'system' ? 'unspecified' : pref);
}

const defaultPrefs: Prefs = { theme: 'system', paper: 'paper', serif: true, fontSize: 18, lineHeight: 1.6 };

/**
 * Local store standing in for the KAMI backend. Every data mutation lives here so it can be
 * swapped for API calls (+ an outbox for offline writes) without touching screens.
 */
export const useStore = create<State>()(
  persist(
    (set, get) => ({
      ...seed,
      prefs: defaultPrefs,

      saveUrl: (raw) => {
        const url = normalizeUrl(raw);
        if (!url) return null;
        const existing = get().articles.find((a) => a.url === url.href);
        if (existing) return existing;
        const site = url.hostname.replace(/^www\./, '');
        const slug = url.pathname.split('/').filter(Boolean).pop() ?? site;
        const title = decodeURIComponent(slug).replace(/[-_]+/g, ' ').replace(/\.\w+$/, '');
        const article: Article = {
          id: uid(),
          url: url.href,
          title: title.charAt(0).toUpperCase() + title.slice(1),
          site,
          blocks: [
            'This link is saved. KAMI will fetch the full text from the server and make it available for offline reading.',
            'Until extraction completes, you can open the original page from the menu.',
          ],
          status: 'inbox',
          favorite: false,
          tags: [],
          progress: 0,
          savedAt: Date.now(),
          pending: true,
        };
        set((s) => ({ articles: [article, ...s.articles] }));
        return article;
      },

      patchArticle: (id, patch) =>
        set((s) => ({ articles: s.articles.map((a) => (a.id === id ? { ...a, ...patch } : a)) })),
      deleteArticle: (id) =>
        set((s) => ({
          articles: s.articles.filter((a) => a.id !== id),
          highlights: s.highlights.filter((h) => h.articleId !== id),
        })),
      bulk: (ids, op) =>
        set((s) => {
          const has = (a: Article) => ids.includes(a.id);
          if (op === 'delete')
            return {
              articles: s.articles.filter((a) => !has(a)),
              highlights: s.highlights.filter((h) => !ids.includes(h.articleId)),
            };
          return {
            articles: s.articles.map((a) => {
              if (!has(a)) return a;
              if (op === 'archive') return { ...a, status: 'archive' as const };
              if (op === 'unarchive') return { ...a, status: 'inbox' as const };
              return { ...a, favorite: true };
            }),
          };
        }),

      addHighlight: (h) =>
        set((s) => ({ highlights: [{ ...h, id: uid(), createdAt: Date.now() }, ...s.highlights] })),
      patchHighlight: (id, patch) =>
        set((s) => ({ highlights: s.highlights.map((h) => (h.id === id ? { ...h, ...patch } : h)) })),
      deleteHighlight: (id) => set((s) => ({ highlights: s.highlights.filter((h) => h.id !== id) })),

      addFeed: (raw) => {
        const url = normalizeUrl(raw);
        if (!url || get().feeds.some((f) => f.url === url.href)) return;
        const feed: Feed = { id: uid(), title: url.hostname.replace(/^www\./, ''), url: url.href };
        set((s) => ({ feeds: [...s.feeds, feed] }));
      },
      markEntry: (id, read) =>
        set((s) => ({ entries: s.entries.map((e) => (e.id === id ? { ...e, read } : e)) })),
      markAllRead: () => set((s) => ({ entries: s.entries.map((e): FeedEntry => ({ ...e, read: true })) })),
      saveEntry: (id) => {
        const entry = get().entries.find((e) => e.id === id);
        if (!entry) return;
        get().saveUrl(entry.url);
        set((s) => ({ entries: s.entries.map((e) => (e.id === id ? { ...e, saved: true, read: true } : e)) }));
      },

      addShelfItem: (item) => set((s) => ({ shelves: [{ ...item, id: uid() }, ...s.shelves] })),
      patchShelfItem: (id, patch) =>
        set((s) => ({ shelves: s.shelves.map((i) => (i.id === id ? { ...i, ...patch } : i)) })),
      deleteShelfItem: (id) => set((s) => ({ shelves: s.shelves.filter((i) => i.id !== id) })),

      setPrefs: (patch) => {
        if (patch.theme) applyTheme(patch.theme);
        set((s) => ({ prefs: { ...s.prefs, ...patch } }));
      },
      resetData: () => set({ ...seed, articles: seed.articles, highlights: seed.highlights }),
    }),
    {
      name: 'kami-store',
      version: 1,
      storage: createJSONStorage(() => storage),
      partialize: ({ articles, highlights, feeds, entries, shelves, prefs }) => ({
        articles,
        highlights,
        feeds,
        entries,
        shelves,
        prefs,
      }),
      onRehydrateStorage: () => (state) => {
        if (state) applyTheme(state.prefs.theme);
      },
    },
  ),
);

export type { HighlightColor };
