/** Pure URL / tag helpers shared by the save flows (no native imports, so they unit-test cleanly). */

export function normalizeTag(value: string): string {
  return value.trim().replace(/\s+/g, ' ').slice(0, 28);
}

export function normalizeUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || /\s/.test(trimmed)) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
    return u.hostname.includes('.') ? u.href : null;
  } catch {
    return null;
  }
}

/** Every distinct link in pasted text (one per line, or anywhere in it). */
export function linksIn(text: string): string[] {
  const found = text.match(/https?:\/\/[^\s<>"']+/gi) ?? text.split(/\s+/);
  return [...new Set(found.map((t) => normalizeUrl(t)).filter((u): u is string => !!u))];
}

/** First http(s) link in shared text ("Look at this https://…"), or the text itself if it is a bare domain. */
export function findUrl(text: string | null | undefined): string | null {
  if (!text) return null;
  const hit = /https?:\/\/[^\s<>"']+/i.exec(text)?.[0];
  return normalizeUrl(hit ?? text.trim());
}
