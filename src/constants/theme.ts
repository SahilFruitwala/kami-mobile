import '@/global.css';

import { Platform } from 'react-native';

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
  },
  dark: {
    text: '#ECE7DD',
    background: '#161513',
    backgroundElement: '#211F1C',
    backgroundSelected: '#2D2A26',
    textSecondary: '#A39B8D',
    accent: '#E08A64',
    border: '#2F2C27',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

/** Reader paper tones (independent of app theme). */
export const Papers = {
  paper: { bg: '#FBF8F1', text: '#2A2622', muted: '#7A7266' },
  white: { bg: '#FFFFFF', text: '#1B1B1B', muted: '#6B6B6B' },
  sepia: { bg: '#F1E6CE', text: '#40331F', muted: '#8A7753' },
  night: { bg: '#121110', text: '#D8D3C8', muted: '#8C867A' },
} as const;
export type PaperTone = keyof typeof Papers;

export const HighlightColors = {
  yellow: '#F6E27A88',
  green: '#A8D8A488',
  blue: '#9CC7EE88',
  pink: '#F2A9C288',
} as const;
export type HighlightColor = keyof typeof HighlightColors;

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

export const MaxContentWidth = 720;
