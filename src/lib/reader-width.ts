/**
 * Column width steps. `rem` is the web's READER_WIDTHS (keep in sync). A max-width does nothing on a
 * phone, so there each step also has its own side margin (px); tablets use the max-width.
 */
export const READER_WIDTHS = [
  { label: 'Narrow', rem: 40, margin: 40 },
  { label: 'Normal', rem: 48, margin: 24 },
  { label: 'Wide', rem: 56, margin: 17 },
  { label: 'Wider', rem: 64, margin: 10 },
  { label: 'Widest', rem: 80, margin: 4 },
] as const;
export const DEFAULT_READER_WIDTH = 1;

/** The page's max-width at the default step; the other steps scale from it in the web's proportions. */
const DEFAULT_MAX_WIDTH = 680;

/** A valid step for any stored or computed value. */
export function clampReaderWidth(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_READER_WIDTH;
  return Math.min(READER_WIDTHS.length - 1, Math.max(0, Math.round(value)));
}

export function columnLayout(step: number): { margin: number; maxWidth: number } {
  const { rem, margin } = READER_WIDTHS[clampReaderWidth(step)];
  return { margin, maxWidth: Math.round((DEFAULT_MAX_WIDTH * rem) / READER_WIDTHS[DEFAULT_READER_WIDTH].rem) };
}
