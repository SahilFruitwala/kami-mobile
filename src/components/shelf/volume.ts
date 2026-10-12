import { familyFor, hash, seeded, type Family } from '@/constants/shelf';

/** What sits on a shelf: a book (articles, books), a VHS clamshell (movies) or a slim DVD case (series). */
export type Medium = 'book' | 'vhs' | 'dvd';

export type Volume = {
  id: string;
  medium: Medium;
  title: string;
  /** Author / site / year — the italic line under a title. */
  byline: string | null;
  /** Small-caps line on the cover ("AI · 2026"). */
  meta: string | null;
  imageUrl: string | null;
  family: Family;
  /** 0..1 — reading length for books, episode count for DVD box sets. Drives spine width. */
  thickness: number;
  /** Red bookmark ribbon (favourites). */
  ribbon?: boolean;
  /** Finished: a "Be kind, rewind" sticker on tapes, a gold dot on books and discs. */
  finished?: boolean;
  /** Dropped / abandoned — shown a little faded. */
  faded?: boolean;
};

export type TitleStyle = 'serif' | 'italic' | 'caps';

/** Everything random about a spine, fixed per item so the shelf looks hand-collected but never reshuffles. */
export type SpineLook = {
  width: number;
  height: number;
  color: string;
  titleStyle: TitleStyle;
  /** Cream label panel on book spines. */
  label: boolean;
  /** Top/bottom decorative bands. */
  bands: boolean;
};

export const SHELF_HEIGHT = 196;

export function spineLook(v: Volume): SpineLook {
  const rand = seeded(hash(v.id));
  const shades = [v.family.dark, v.family.mid, v.family.mid, v.family.light];
  const styles: TitleStyle[] = ['serif', 'italic', 'caps'];
  if (v.medium === 'vhs') {
    // VHS boxes are all the same size; their sleeves differ.
    return { width: 40, height: 182 + Math.round(rand() * 2), color: shades[Math.floor(rand() * 3)], titleStyle: 'caps', label: rand() > 0.5, bands: true };
  }
  if (v.medium === 'dvd') {
    return {
      width: Math.round(15 + v.thickness * 23),
      height: 168,
      color: shades[Math.floor(rand() * shades.length)],
      titleStyle: rand() > 0.5 ? 'caps' : 'serif',
      label: false,
      bands: rand() > 0.4,
    };
  }
  return {
    width: Math.round(22 + v.thickness * 24 + rand() * 6),
    height: Math.round(146 + rand() * 42),
    color: shades[Math.floor(rand() * shades.length)],
    titleStyle: styles[Math.floor(rand() * styles.length)],
    label: rand() > 0.62,
    bands: rand() > 0.3,
  };
}

/** Cover proportions per medium (book 2:3, VHS sleeve ~4:7.5, DVD case ~5.3:7.5). */
export const coverAspect = (m: Medium) => (m === 'vhs' ? 1.72 : m === 'dvd' ? 1.42 : 1.45);

export { familyFor };
