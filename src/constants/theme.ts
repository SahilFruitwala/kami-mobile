import { Platform } from 'react-native';

import type { HighlightColorId } from '@/lib/api/types';

/** Calm, warm "paper" palette. */
export const Colors = {
  light: {
    text: '#2A2622',
    background: '#FBF8F1',
    backgroundElement: '#F2EDE1',
    backgroundSelected: '#E7E0D0',
    textSecondary: '#7A7266',
    accent: '#B5502D',
    border: '#E4DDCC',
    danger: '#B23A2B',
    /** Bamboo: done / chosen / progress underway. */
    success: '#6E7D6A',
    /** Text and icons on an accent fill. */
    onAccent: '#FFFFFF',
  },
  dark: {
    text: '#ECE7DD',
    background: '#161513',
    backgroundElement: '#211F1C',
    backgroundSelected: '#2D2A26',
    textSecondary: '#A39B8D',
    accent: '#E08A64',
    border: '#2F2C27',
    danger: '#E8735F',
    success: '#6E7D6A',
    onAccent: '#FFFFFF',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;
export type Theme = Record<ThemeColor, string>;

/** Reader paper tones (independent of app theme). */
export const Papers = {
  paper: { bg: '#FBF8F1', text: '#2A2622', muted: '#7A7266', element: '#F2EDE1', selected: '#E7E0D0', border: '#E4DDCC', accent: '#B5502D' },
  white: { bg: '#FFFFFF', text: '#1B1B1B', muted: '#6B6B6B', element: '#F3F3F1', selected: '#E8E8E5', border: '#E3E3E0', accent: '#B5502D' },
  sepia: { bg: '#F1E6CE', text: '#40331F', muted: '#8A7753', element: '#E9DCBF', selected: '#DFD0AE', border: '#D8C7A3', accent: '#A4482A' },
  night: { bg: '#121110', text: '#D8D3C8', muted: '#8C867A', element: '#1E1C1A', selected: '#2A2724', border: '#2F2C27', accent: '#E08A64' },
} as const;
export type PaperTone = keyof typeof Papers;
export const PAPER_TONES = Object.keys(Papers) as PaperTone[];

/** A paper tone expressed as an app theme, so sheets and controls in the reader match the page. */
export function paperTheme(tone: PaperTone): Theme {
  const p = Papers[tone];
  return {
    text: p.text,
    background: p.bg,
    backgroundElement: p.element,
    backgroundSelected: p.selected,
    textSecondary: p.muted,
    accent: p.accent,
    border: p.border,
    danger: tone === 'night' ? Colors.dark.danger : Colors.light.danger,
    success: Colors.light.success,
    onAccent: Colors.light.onAccent,
  };
}

/** Ink colours, shared with the web app (vermilion / bamboo / sumi). Translucent so text stays legible. */
export const HighlightColors: Record<HighlightColorId, string> = {
  vermilion: '#C84B3166',
  bamboo: '#6E7D6A77',
  sumi: '#43403A44',
};
export type HighlightColor = HighlightColorId;
/** Every ink, in display order. */
export const HIGHLIGHT_INKS = Object.keys(HighlightColors) as HighlightColor[];

/** Opaque swatch colour for each ink. */
export const HighlightSwatches: Record<HighlightColor, string> = { vermilion: '#C84B31', bamboo: '#6E7D6A', sumi: '#43403A' };

/** Fraunces, the web app's display face. Loaded at launch (see `_layout.tsx`); weights are separate families. */
export const Serif = { regular: 'Fraunces_400Regular', semibold: 'Fraunces_600SemiBold', bold: 'Fraunces_700Bold' } as const;

export const Fonts = Platform.select({
  ios: { sans: 'system-ui', serif: 'ui-serif', rounded: 'ui-rounded', mono: 'ui-monospace' },
  default: { sans: 'normal', serif: 'serif', rounded: 'normal', mono: 'monospace' },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

export const Spacing = { half: 2, one: 4, two: 8, three: 16, four: 24, five: 32, six: 64 } as const;

/** Corner radii: tags and covers (sm), inputs, cards and buttons (lg), sheets (xl), chips and pills (pill). */
export const Radius = { sm: 4, md: 8, lg: 12, xl: 20, pill: 999 } as const;

export const MaxContentWidth = 720;
