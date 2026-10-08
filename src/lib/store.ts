import { storage } from './storage';
import { Appearance } from 'react-native';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import type { HighlightColor, PaperTone } from '@/constants/theme';
import { highlightRange, overlaps } from './highlights';
import { seed } from './seed';
import { episodeKey, seriesStatus, totalEpisodes } from './shelves';
import type { Article, Db, FeedEntry, Feed, Highlight, ShelfItem, ShelfStatus } from './types';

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
  /** Adds a highlight, replacing any it overlaps in the same paragraph (their note carries over). */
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
  setShelfStatus: (id: string, status: ShelfStatus) => void;
  /** Series: tick one episode on/off. */
  toggleEpisode: (id: string, season: number, episode: number) => void;
  /** Series: tick/clear a whole season, or every season when `season` is omitted. */
  setEpisodesWatched: (id: string, watched: boolean, season?: number) => void;
  /** Books: current page (and page count when known). */
  setBookProgress: (id: string, page: number, total?: number) => void;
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

/** Apply a new watched-episode set, keeping progress/total/status in step (series status is derived). */
function withEpisodes(item: ShelfItem, watched: string[]): ShelfItem {
  const total = totalEpisodes(item.seasons) || item.total || 0;
  const status = seriesStatus(watched.length, total, item.status === 'abandoned' && watched.length > (item.watched?.length ?? 0) ? 'active' : item.status);
  return {
    ...item,
    watched,
    progress: watched.length,
    total: total || undefined,
    status,
    completedAt: status === 'done' ? (item.completedAt ?? Date.now()) : undefined,
  };
}

/** v1 → v2: shelf items gain createdAt and (for series) a season list built from the old episode total. */
function migrateShelves(items: ShelfItem[]): ShelfItem[] {
  return items.map((i) => {
    const seed_ = seed.shelves.find((x) => x.id === i.id);
    const next: ShelfItem = { ...seed_, ...i, createdAt: i.createdAt ?? seed_?.createdAt ?? Date.now() };
    if (next.kind === 'series' && !next.seasons?.length && next.total) {
      next.seasons = [{ number: 1, episodes: next.total }];
      next.watched = Array.from({ length: Math.min(next.progress ?? 0, next.total) }, (_, n) => episodeKey(1, n + 1));
    }
    return next;
  });
}

/** v1 → v2: paragraph highlights gain a character range, located by their saved text. */
function migrateHighlights(highlights: Highlight[], articles: Article[]): Highlight[] {
  return highlights.map((h) => {
    if (h.start != null) return h;
    const text = (articles.find((a) => a.id === h.articleId)?.blocks[h.block] ?? '').replace(/^# /, '');
    const at = text.indexOf(h.text);
    return at >= 0 ? { ...h, start: at, end: at + h.text.length } : h;
  });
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
        set((s) => {
          const raw = s.articles.find((a) => a.id === h.articleId)?.blocks[h.block] ?? '';
          const text = raw.replace(/^# /, '');
          const range = highlightRange(h, text);
          const replaced = s.highlights.filter(
            (x) => x.articleId === h.articleId && x.block === h.block && overlaps(highlightRange(x, text), range),
          );
          const note = h.note ?? replaced.map((x) => x.note).filter(Boolean).join(' · ') ?? undefined;
          return {
            highlights: [
              { ...h, note: note || undefined, id: uid(), createdAt: Date.now() },
              ...s.highlights.filter((x) => !replaced.includes(x)),
            ],
          };
        }),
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

      addShelfItem: (item) => set((s) => ({ shelves: [{ ...item, id: uid(), createdAt: Date.now() }, ...s.shelves] })),
      patchShelfItem: (id, patch) =>
        set((s) => ({ shelves: s.shelves.map((i) => (i.id === id ? { ...i, ...patch } : i)) })),
      deleteShelfItem: (id) => set((s) => ({ shelves: s.shelves.filter((i) => i.id !== id) })),
      setShelfStatus: (id, status) =>
        set((s) => ({
          shelves: s.shelves.map((i) =>
            i.id === id ? { ...i, status, completedAt: status === 'done' ? (i.completedAt ?? Date.now()) : undefined } : i,
          ),
        })),
      toggleEpisode: (id, season, episode) =>
        set((s) => ({
          shelves: s.shelves.map((i) => {
            if (i.id !== id) return i;
            const key = episodeKey(season, episode);
            const watched = i.watched?.includes(key) ? i.watched.filter((k) => k !== key) : [...(i.watched ?? []), key];
            return withEpisodes(i, watched);
          }),
        })),
      setEpisodesWatched: (id, on, season) =>
        set((s) => ({
          shelves: s.shelves.map((i) => {
            if (i.id !== id) return i;
            const seasons = (i.seasons ?? []).filter((x) => season == null || x.number === season);
            const keys = seasons.flatMap((x) => Array.from({ length: x.episodes }, (_, n) => episodeKey(x.number, n + 1)));
            const rest = (i.watched ?? []).filter((k) => !keys.includes(k));
            return withEpisodes(i, on ? [...rest, ...keys] : rest);
          }),
        })),
      setBookProgress: (id, page, total) =>
        set((s) => ({
          shelves: s.shelves.map((i) => {
            if (i.id !== id) return i;
            const count = total ?? i.total;
            const progress = Math.max(0, count ? Math.min(page, count) : page);
            const status: ShelfStatus =
              count && progress >= count ? 'done' : progress > 0 && i.status !== 'abandoned' ? 'active' : i.status;
            return { ...i, progress, total: count, status, completedAt: status === 'done' ? (i.completedAt ?? Date.now()) : undefined };
          }),
        })),

      setPrefs: (patch) => {
        if (patch.theme) applyTheme(patch.theme);
        set((s) => ({ prefs: { ...s.prefs, ...patch } }));
      },
      resetData: () => set({ ...seed, articles: seed.articles, highlights: seed.highlights }),
    }),
    {
      name: 'kami-store',
      version: 2,
      migrate: (persisted, version) => {
        const state = persisted as Partial<State>;
        if (version < 2 && state.shelves) state.shelves = migrateShelves(state.shelves);
        if (version < 2 && state.highlights) state.highlights = migrateHighlights(state.highlights, state.articles ?? []);
        return state as State;
      },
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
