/* Ported from the web app's `src/lib/import/types.ts`: keep in sync. */
/** Shared shapes for the import bridges (read-later libraries + Letterboxd). */

import type { ImportLink } from "@/lib/api/types";

export type { ImportLink };
export type ImportHighlight = NonNullable<ImportLink["highlights"]>[number];

export type ReadLaterSource = "pocket" | "instapaper" | "matter" | "omnivore";

export const READ_LATER_LABELS: Record<ReadLaterSource, string> = {
  pocket: "Pocket",
  instapaper: "Instapaper",
  matter: "Matter",
  omnivore: "Omnivore",
};

export type ParsedReadLater = {
  source: ReadLaterSource;
  /** Valid, de-duplicated links. */
  links: ImportLink[];
  /** Rows with no usable http(s) address (blank, malformed, `instapaper-private://`…). */
  invalid: number;
  /** Repeated URLs inside the file (the richest row is kept). */
  duplicates: number;
};

/** One film for `POST /api/shelves/movie/import`. */
export type ImportMovie = {
  title: string;
  year?: number;
  /** 0.5–5 in half stars. */
  rating?: number;
  status: "to_try" | "done";
  letterboxdUri?: string;
  /** ISO date the film was watched / rated. */
  date?: string;
};

export type ParsedLetterboxd = {
  movies: ImportMovie[];
  /** Repeated title+year across (or inside) the files. */
  duplicates: number;
};
