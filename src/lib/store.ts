import { storage } from './storage';
import { Appearance } from 'react-native';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import type { PaperTone } from '@/constants/theme';
import { seed } from './seed';
import { saveLink } from './library-actions';
import { episodeKey, seriesStatus, totalEpisodes } from './shelves';
import type { Db, FeedEntry, Feed, ShelfItem, ShelfStatus } from './types';

export type ThemePref = 'system' | 'light' | 'dark';

export type Prefs = {
  theme: ThemePref;
  paper: PaperTone;
  serif: boolean;
  fontSize: number;
  lineHeight: number;
};

type Actions = {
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
        void saveLink(entry.url);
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
      resetData: () => set({ ...seed }),
    }),
    {
      name: 'kami-store',
      version: 2,
      migrate: (persisted, version) => {
        const state = persisted as Partial<State>;
        if (version < 2 && state.shelves) state.shelves = migrateShelves(state.shelves);
        return state as State;
      },
      storage: createJSONStorage(() => storage),
      partialize: ({ feeds, entries, shelves, prefs }) => ({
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

