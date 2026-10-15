import { Platform } from 'react-native';

import type { HighlightColorId } from '@/lib/api/types';

/**
 * Gloss — the web app's theme: warm paper, editorial serif, near-monochrome chrome. Colour lives in
 * the content (tag spines, covers, posters). The primary fill is ink (`accent`), with `onAccent` for
 * its label so it inverts in the dark. Red (`accentRed`) is only for the bookmark ribbon, the drop
 * cap and errors. Mirrors `src/styles.css` + `src/styles/gloss.css` in the web repo.
 */
export const Colors = {
  light: {
    text: '#211E17',
    textSoft: '#4A463D',
    textSecondary: '#8A857A',
    textFaint: '#A9A396',
    background: '#F6F3EA',
    surface: '#FBFAF6',
    backgroundElement: '#EFEBE0',
    backgroundSelected: '#E7E4DC',
    border: '#E7E4DC',
    faint: '#CFC9BC',
    accent: '#211E17',
    onAccent: '#FBFAF6',
    accentRed: '#B8443A',
    danger: '#A6331B',
    ok: '#4A774C',
    /** Done / chosen / progress underway. */
    success: '#4A774C',
    shelf: '#D0C1AE',
    shelfTop: '#E2D6C6',
    shelfEdge: '#B9A891',
    bookend: '#8E8A82',
    cream: '#F6F1DE',
    shadow: 'rgba(33, 30, 23, 0.10)',
  },
  dark: {
    // "Reading room at night": same warmth, lamp-lit.
    text: '#EFE8DA',
    textSoft: '#C9C0B0',
    textSecondary: '#9A9284',
    textFaint: '#6E675B',
    background: '#16130F',
    surface: '#1F1B16',
    backgroundElement: '#241F19',
    backgroundSelected: '#302A22',
    border: '#302A22',
    faint: '#3D362C',
    accent: '#EFE8DA',
    onAccent: '#16130F',
    accentRed: '#D9766A',
    danger: '#D9766A',
    ok: '#9DB89A',
    success: '#9DB89A',
    shelf: '#4A3B2C',
    shelfTop: '#5C4A37',
    shelfEdge: '#33281E',
    bookend: '#5B554C',
    cream: '#E9E1C8',
    shadow: 'rgba(0, 0, 0, 0.45)',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;
export type Theme = Record<ThemeColor, string>;

/**
 * Reader paper tones (independent of app theme), matching the web reader's Pale Washi / Aged Rice
 * Paper / Sumi Dark, plus plain white. Ids are kept from earlier builds so saved prefs still apply.
 */
export const Papers = {
  paper: { label: 'Pale', bg: '#FBFAF6', text: '#211E17', soft: '#4A463D', muted: '#8A857A', element: '#EFEBE0', selected: '#E7E4DC', border: '#E7E4DC', surface: '#FFFFFF', accent: '#B8443A', dark: false },
  sepia: { label: 'Aged', bg: '#F6EFE6', text: '#1D1B18', soft: '#58413C', muted: '#8C716B', element: '#ECE0CB', selected: '#DDD0B8', border: '#DDD0B8', surface: '#FBF6EC', accent: '#B8443A', dark: false },
  white: { label: 'White', bg: '#FFFFFF', text: '#1B1B1B', soft: '#3F3F3F', muted: '#6B6B6B', element: '#F3F3F1', selected: '#E8E8E5', border: '#E3E3E0', surface: '#FFFFFF', accent: '#B8443A', dark: false },
  night: { label: 'Sumi', bg: '#1C1B1A', text: '#EDE7E2', soft: '#C8C2B8', muted: '#8A847C', element: '#211F1E', selected: '#2E2B28', border: '#34302C', surface: '#252320', accent: '#D9766A', dark: true },
} as const;
export type PaperTone = keyof typeof Papers;
export const PAPER_TONES = Object.keys(Papers) as PaperTone[];
export const paperLabel = (p: PaperTone) => Papers[p].label;

/** A paper tone expressed as an app theme, so sheets and controls in the reader match the page. */
export function paperTheme(tone: PaperTone): Theme {
  const p = Papers[tone];
  const base = p.dark ? Colors.dark : Colors.light;
  return {
    ...base,
    text: p.text,
    textSoft: p.soft,
    textSecondary: p.muted,
    background: p.bg,
    surface: p.surface,
    backgroundElement: p.element,
    backgroundSelected: p.selected,
    border: p.border,
    accent: p.text,
    onAccent: p.bg,
    accentRed: p.accent,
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

/** System font stacks (the reader's DOM component and fallbacks). */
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

/**
 * Gloss faces, bundled with the app (loaded in the root layout): Newsreader for display and reading,
 * Inter for UI. Custom fonts don't synthesise weights on Android, so each weight is its own family —
 * use these instead of `fontWeight`.
 */
export const Type = {
  display: 'Newsreader_400Regular',
  displayItalic: 'Newsreader_400Regular_Italic',
  displayMedium: 'Newsreader_500Medium',
  sans: 'Inter_400Regular',
  sansMedium: 'Inter_500Medium',
  sansSemiBold: 'Inter_600SemiBold',
  sansBold: 'Inter_700Bold',
} as const;


/** Gloss motion: ease-out curve and the three durations everything uses. */
export const Motion = { quick: 100, fast: 180, slow: 300 } as const;

export const Spacing = { half: 2, one: 4, two: 8, three: 16, four: 24, five: 32, six: 64 } as const;

/**
 * Corner radii. Gloss (web): 10px controls, 12px search fields, 16px cards, pills everywhere else.
 * Also: tags and covers (sm), small surfaces (md), inputs and rows (lg), sheets (xl).
 */
export const Radius = { sm: 4, md: 8, control: 10, lg: 12, field: 12, card: 16, xl: 20, pill: 999 } as const;

export const MaxContentWidth = 720;
