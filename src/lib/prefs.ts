import { Appearance } from 'react-native';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import type { PaperTone } from '@/constants/theme';

import { storage } from './storage';

export type ThemePref = 'system' | 'light' | 'dark';

/** Device-local UI preferences (never synced). */
export type Prefs = {
  theme: ThemePref;
  paper: PaperTone;
  serif: boolean;
  fontSize: number;
  lineHeight: number;
  /** Reopen an article at the saved scroll position. */
  resume: boolean;
  /** expo-speech rate; 1 is normal speed. */
  ttsRate: number;
  /** Offer the link on the clipboard when saving. */
  detectClipboard: boolean;
};

export const FONT_SIZE = { min: 14, max: 30 } as const;
export const TTS_RATE = { min: 0.5, max: 2 } as const;

const defaults: Prefs = {
  theme: 'system',
  paper: 'paper',
  serif: true,
  fontSize: 18,
  lineHeight: 1.6,
  resume: true,
  ttsRate: 1,
  detectClipboard: true,
};

function applyTheme(pref: ThemePref) {
  Appearance.setColorScheme(pref === 'system' ? 'unspecified' : pref);
}

type State = { prefs: Prefs; setPrefs: (patch: Partial<Prefs>) => void; resetPrefs: () => void };

export const usePrefs = create<State>()(
  persist(
    (set) => ({
      prefs: defaults,
      setPrefs: (patch) => {
        if (patch.theme) applyTheme(patch.theme);
        set((s) => ({ prefs: { ...s.prefs, ...patch } }));
      },
      resetPrefs: () => {
        applyTheme(defaults.theme);
        set({ prefs: defaults });
      },
    }),
    {
      name: 'kami-prefs',
      version: 1,
      storage: createJSONStorage(() => storage),
      partialize: ({ prefs }) => ({ prefs }),
      // New fields get their defaults when an older blob is loaded.
      merge: (persisted, current) => ({ ...current, prefs: { ...defaults, ...(persisted as Partial<State>)?.prefs } }),
      onRehydrateStorage: () => (state) => {
        if (state) applyTheme(state.prefs.theme);
      },
    },
  ),
);
