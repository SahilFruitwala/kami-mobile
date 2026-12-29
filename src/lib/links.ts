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

const CLOSERS: Record<string, string> = { ')': '(', ']': '[', '}': '{' };

/** Without the punctuation that ends a sentence or closes a bracket around a link; "/Tea_(drink)" keeps its own. */
function trimEnd(link: string): string {
  let end = link.length;
  for (; end > 0; end--) {
    const last = link[end - 1];
    const opener = CLOSERS[last];
    const wraps = opener ? link.slice(0, end).split(last).length > link.slice(0, end).split(opener).length : false;
    if (!wraps && !/['”’.,;!?]/.test(last)) break;
  }
  return link.slice(0, end);
}

/**
 * Every distinct link in pasted text: one per line, or separated by commas or spaces, with or without
 * https. Follows web `parseBulkUrls`, but leaves commas, brackets and leading digits that belong to an address.
 */
export function linksIn(text: string): string[] {
  const found = new Set<string>();
  const add = (link: string) => {
    const url = normalizeUrl(trimEnd(link));
    // The whole address counts: YouTube ids can differ only in case.
    if (url) found.add(url);
  };
  for (const word of text.replace(/[<>"]/g, ' ').split(/\s+|[,;]+(?=https?:\/\/|www\.)/i)) {
    const scheme = word.search(/https?:\/\//i);
    if (scheme >= 0) {
      add(word.slice(scheme));
      continue;
    }
    for (const part of word.split(/[,;]+/)) {
      const bare = part.replace(/^[-*•([{'“‘/]+/, '');
      if (/^[\w-]+(\.[\w-]+)*\.[a-z]{2,}([/:?#]|$)/i.test(trimEnd(bare))) add(bare);
    }
  }
  return [...found];
}

/** First http(s) link in shared text ("Look at this https://…"), or the text itself if it is a bare domain. */
export function findUrl(text: string | null | undefined): string | null {
  if (!text) return null;
  const hit = /https?:\/\/[^\s<>"']+/i.exec(text)?.[0];
  return normalizeUrl(hit ?? text.trim());
}
