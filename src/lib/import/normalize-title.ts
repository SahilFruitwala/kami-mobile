/* Ported from the web app's `src/lib/normalize-title.ts`: keep in sync. */
/** Lowercase, punctuation-stripped title for duplicate checks (mirrors shelf). */
export function normalizeTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}
