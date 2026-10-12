import { Easing } from 'react-native-reanimated';

/**
 * Shelf look & motion: per-topic colour families, the plank, and the timing tokens from the
 * "App UI/UX & Animation Design Spec". The chrome stays near-monochrome; colour lives in the spines.
 */

/** A topic's colour family. Spines pick a shade from it; covers use the darkest. */
export type Family = { dark: string; mid: string; light: string; tint: string };

export const Families: Family[] = [
  { dark: '#42356B', mid: '#6B58A8', light: '#A797D6', tint: '#ECE8F4' }, // AI
  { dark: '#6E2457', mid: '#9B3A7C', light: '#D59BC4', tint: '#F5EAEE' }, // Coding agents
  { dark: '#5C6324', mid: '#7F8A36', light: '#B7BE7A', tint: '#EEF0DC' }, // Inference & GPUs
  { dark: '#2E6B5E', mid: '#3F8A78', light: '#8CC2B2', tint: '#E6F0EC' }, // Tools for thought
  { dark: '#2F3E77', mid: '#4A5FA8', light: '#93A3D6', tint: '#E8ECF6' }, // Computing
  { dark: '#385A3F', mid: '#4A774C', light: '#9DB89A', tint: '#E3ECDC' }, // Science
  { dark: '#5D3D2E', mid: '#8A5A47', light: '#C9A493', tint: '#F1E0D8' }, // DevRel & docs
  { dark: '#7A3B22', mid: '#B0562F', light: '#DE9F7E', tint: '#F6E6DC' }, // vermilion
  { dark: '#3D4A52', mid: '#5B6E7A', light: '#A3B3BC', tint: '#E7ECEE' }, // slate
];

/** Untagged / unknown things sit on a quiet warm grey. */
export const NeutralFamily: Family = { dark: '#4A453C', mid: '#6F685C', light: '#B3AC9F', tint: '#EFECE4' };

export const ShelfColors = {
  light: { plank: '#D0C1AE', plankTop: '#E2D6C6', bookend: '#8E8A82', cream: '#F6F1DE', ink: '#211E17', red: '#B8443A' },
  dark: { plank: '#4A3F33', plankTop: '#5E5244', bookend: '#5A564F', cream: '#F6F1DE', ink: '#211E17', red: '#D0574B' },
} as const;

/** Stable 32-bit hash, so the same item always gets the same spine. */
export function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Deterministic 0..1 values from a seed (mulberry32). */
export function seeded(seed: number) {
  let a = seed || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const familyFor = (key: string | null | undefined): Family => (key ? Families[hash(key.toLowerCase()) % Families.length] : NeutralFamily);

/** Motion tokens. "The object moves, the world fades." */
export const Motion = {
  easeOut: Easing.bezier(0.22, 1, 0.36, 1),
  easeInOut: Easing.bezier(0.65, 0, 0.35, 1),
  easeIn: Easing.bezier(0.55, 0, 1, 0.45),
  /** Book flying out / back (~5% overshoot). */
  springBook: { stiffness: 260, damping: 26, mass: 1 },
  xs: 100,
  s: 180,
  m: 300,
  l: 600,
  perspective: 1600,
  /** The page behind an open book fades to this. */
  dimTo: 0.35,
} as const;
