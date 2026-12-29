/** Small display formatters shared by screens. */

/** "sepia" → "Sepia". */
export const capitalize = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/** Compact age: "now", "5m", "3h", "2d". */
export function timeAgo(ts: number) {
  const m = Math.round((Date.now() - ts) / 60000);
  if (m < 1) return 'now';
  if (m < 60) return `${m}m`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h`;
  return `${Math.round(h / 24)}d`;
}

/** "1 article" / "3 articles". */
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Trimmed text, or null when blank — so a cleared form field clears on the server. */
export const blankToNull = (v: string) => v.trim() || null;

/** Reading time: "8 min", "1h 5m". */
export const formatMinutes = (m: number) => (m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${Math.max(1, m)} min`);
