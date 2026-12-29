import { Appearance } from 'react-native';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import type { PaperTone } from '@/constants/theme';
import type { HighlightColorId } from '@/lib/api/types';
import type { LocalCharacter } from '@/lib/characters';
import { DEFAULT_NARRATION_VOICE, isNarrationVoice, type NarrationVoiceId } from '@/lib/narration/voices';

import { DEFAULT_READER_WIDTH, clampReaderWidth } from './reader-width';
import { storage } from './storage';

export type ThemePref = 'system' | 'light' | 'dark';

/** Reader typefaces (system font stacks — nothing to download). */
export const READER_FONTS = {
  serif: { label: 'Serif', css: "'Iowan Old Style', 'Charter', 'Source Serif Pro', Georgia, 'Noto Serif', serif" },
  book: { label: 'Book', css: "'Palatino', 'Palatino Linotype', 'Book Antiqua', 'Noto Serif', serif" },
  sans: { label: 'Sans', css: "-apple-system, system-ui, 'Segoe UI', Roboto, 'Noto Sans', sans-serif" },
  mono: { label: 'Mono', css: "ui-monospace, 'SF Mono', Menlo, 'Roboto Mono', monospace" },
} as const;
export type ReaderFont = keyof typeof READER_FONTS;
export const READER_FONT_IDS = Object.keys(READER_FONTS) as ReaderFont[];

/** Device-local UI preferences (never synced). */
export type Prefs = {
  theme: ThemePref;
  paper: PaperTone;
  font: ReaderFont;
  fontSize: number;
  lineHeight: number;
  /** Column width step: an index into READER_WIDTHS. */
  columnWidth: number;
  /** Reopen an article at the saved scroll position. */
  resume: boolean;
  /** expo-speech rate; 1 is normal speed. */
  ttsRate: number;
  /** Offer the link on the clipboard when saving. */
  detectClipboard: boolean;
  /** After a link arrives from the share sheet: open it, or stay in the library. */
  afterShare: 'open' | 'library';
  /** expo-speech voice identifier; null = the system default for the language. */
  ttsVoice: string | null;
  /** Download an article's images when it is saved, so they show offline. */
  offlineImages: boolean;
  /** Ink pre-selected in the highlight panel. */
  ink: HighlightColorId;
  /** The welcome pages have been seen on this device. */
  onboarded: boolean;
  /** File new, untagged articles with AI (when the server has AI on). */
  autoOrganize: boolean;
  /** The signed-in user agreed that articles may be sent to AI services. Cleared on sign-out. */
  aiConsent: boolean;
  /** Voice picked for new server-made audio. */
  narrationVoice: NarrationVoiceId;
  /** Playback speed of server-made audio. */
  narrationSpeed: number;
  /** Portrait picked on this device, and by which account. */
  character: LocalCharacter | null;
};

export const FONT_SIZE = { min: 14, max: 30 } as const;
export const TTS_RATE = { min: 0.5, max: 2 } as const;
export const LINE_HEIGHTS = [
  { label: 'Tight', value: 1.4 },
  { label: 'Normal', value: 1.6 },
  { label: 'Roomy', value: 1.8 },
] as const;

const defaults: Prefs = {
  theme: 'system',
  paper: 'paper',
  font: 'serif',
  fontSize: 18,
  lineHeight: 1.6,
  columnWidth: DEFAULT_READER_WIDTH,
  resume: true,
  ttsRate: 1,
  detectClipboard: true,
  afterShare: 'open',
  ttsVoice: null,
  offlineImages: true,
  ink: 'vermilion',
  onboarded: false,
  autoOrganize: true,
  aiConsent: false,
  narrationVoice: DEFAULT_NARRATION_VOICE,
  narrationSpeed: 1,
  character: null,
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
      merge: (persisted, current) => {
        const saved = (persisted as { prefs?: Partial<Prefs> & { serif?: boolean } } | undefined)?.prefs ?? {};
        // `tripModel` belonged to the removed trip agent.
        const { serif, tripModel: _tripModel, ...rest } = saved as typeof saved & { tripModel?: unknown };
        // v1 stored a serif on/off switch; anyone upgrading has already been through onboarding.
        const legacy: Partial<Prefs> = serif === undefined ? {} : { font: serif ? 'serif' : 'sans', onboarded: true };
        const prefs = { ...defaults, ...legacy, ...rest };
        if (!isNarrationVoice(prefs.narrationVoice)) prefs.narrationVoice = DEFAULT_NARRATION_VOICE;
        prefs.columnWidth = clampReaderWidth(prefs.columnWidth);
        return { ...current, prefs };
      },
      onRehydrateStorage: () => (state) => {
        if (state) applyTheme(state.prefs.theme);
      },
    },
  ),
);
