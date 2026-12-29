/**
 * Saving many links: what to send, and what became of each one. No React, no store, no toasts, so every
 * outcome can be tested on its own. Ported from the KAMI web repo (src/lib/bulk-save.ts) — keep in sync.
 * Only here: links are kept on the device while offline (`kept`), and a link that was sent without an
 * answer is `unsure`.
 */
import { ApiError } from '@/lib/api/client';
import type { BulkSaveBody } from '@/lib/api/library';
import type { BulkSaveLinksResult, LibraryItem } from '@/lib/api/types';
import { plural } from '@/lib/format';
import { normalizeTag, normalizeUrl } from '@/lib/links';

/**
 * Links per request — extraction makes each call slower than a plain save, so large batches go out in
 * chunks with progress between them.
 */
export const BULK_CHUNK = 10;

// Web `LIBRARY_LIMITS`.
const MAX_URL = 2000;
const MAX_TAGS = 12;

export type BulkLink = {
  url: string;
  /**
   * Sent before, without an answer, so the server may have it. Keeping it offline as a new link would later
   * overwrite that article, so it waits for a connection instead.
   */
  unsure?: boolean;
};

export type BulkTarget = { folderId: string | null; tags: string[] };

export type BulkOutcome = BulkLink & {
  /**
   * - `saved`: with its text
   * - `unread`: saved as a link, as its text couldn't be read
   * - `kept`: saved on this device while offline, to sync later
   * - `already`: was in the library, left as it was
   * - `failed`: not saved
   */
  status: 'saved' | 'unread' | 'kept' | 'already' | 'failed';
  reason?: string;
  /** A failure that could go better next time. */
  retry?: boolean;
};

const TOO_LONG = 'This link is too long to save.';
const UNSURE = "KAMI didn't say what became of this link. Retry to check.";
const UNREAD = "KAMI couldn't read the page's text.";
const OFFLINE = "You're offline.";

/** Tags as stored: tidied, without repeats (ignoring case), and within the limit. */
export function cleanTags(tags: string[]): string[] {
  const out = new Map<string, string>();
  for (const tag of tags.map(normalizeTag)) {
    if (tag && !out.has(tag.toLowerCase())) out.set(tag.toLowerCase(), tag);
  }
  return [...out.values()].slice(0, MAX_TAGS);
}

/** What one answered request says about each link it carried. */
export function outcomesOf(links: BulkLink[], result: BulkSaveLinksResult): BulkOutcome[] {
  const skipped = new Set(result.skipped);
  const errors = new Map(result.errors.map((e) => [e.url, e]));
  const unread = new Map((result.unread ?? []).map((u) => [u.url, u.reason]));
  // A server from before `unread` still returns the empty article.
  const empty = new Set(result.unread ? [] : result.saved.filter((i) => i.wordCount === 0).map((i) => i.url));
  // Everything the answer names is accounted for. Of the rest, a saved article may carry another address
  // (after a redirect), so they count as saved only if there is an article for each.
  const named = (l: BulkLink) => errors.has(l.url) || skipped.has(l.url) || unread.has(l.url);
  const silent = links.filter((l) => !named(l));
  const items = new Set(result.saved.flatMap((i) => [i.url, i.canonicalUrl]));
  const allThere = result.saved.length - unread.size >= silent.length;
  return links.map(({ url }) => {
    const href = normalizeUrl(url) ?? url;
    const error = errors.get(url);
    if (error) return { url, status: 'failed', reason: error.error, retry: error.retry === true };
    if (skipped.has(url)) return { url, status: 'already' };
    const reason = unread.get(url) ?? (empty.has(href) ? UNREAD : undefined);
    if (reason) return { url, status: 'unread', reason };
    if (allThere || items.has(href)) return { url, status: 'saved' };
    return { url, status: 'failed', reason: UNSURE, retry: true, unsure: true };
  });
}

/** Why a whole request failed, whether the next one would too, and whether the server may have saved it anyway. */
export function requestFailure(err: unknown, offline: boolean): { reason: string; stop: boolean; unsure: boolean } {
  if (!(err instanceof ApiError)) {
    return { reason: offline ? OFFLINE : 'The connection to KAMI dropped.', stop: false, unsure: true };
  }
  if (err.status === 401) return { reason: "You're signed out. Sign in, then retry.", stop: true, unsure: false };
  if (err.status === 429) return { reason: 'Too many links at once. Wait a few minutes, then retry.', stop: true, unsure: false };
  // The server's own sentence about the folder.
  if (err.status === 404) return { reason: err.message, stop: true, unsure: false };
  if (err.status >= 500) return { reason: 'KAMI had a problem saving this.', stop: false, unsure: true };
  return { reason: "KAMI didn't accept this request.", stop: false, unsure: false };
}

/**
 * Send the links chunk by chunk. A request that fails marks only its own links as failed; the rest still go
 * out, unless the reason would stop them too (signed out, over the limit). Then they are listed as failed
 * without being sent. While offline nothing is sent, and links are kept on the device.
 */
export async function runBulkSave(
  links: BulkLink[],
  target: BulkTarget,
  io: {
    send: (body: BulkSaveBody) => Promise<BulkSaveLinksResult>;
    isOffline: () => Promise<boolean>;
    /** Store links on the device, to sync later. */
    keep: (urls: string[]) => Promise<void>;
    /** After each chunk. Returning false abandons the run (signed out). */
    onChunk: (outcomes: BulkOutcome[], saved: LibraryItem[]) => Promise<boolean>;
  },
): Promise<void> {
  let stopped = '';
  for (let i = 0; i < links.length; i += BULK_CHUNK) {
    const chunk = links.slice(i, i + BULK_CHUNK);
    // A server from before per-link errors would refuse the whole chunk.
    const tooLong = chunk.filter((l) => l.url.length > MAX_URL);
    const sent = chunk.filter((l) => l.url.length <= MAX_URL);
    const outcomes: BulkOutcome[] = tooLong.map(({ url }) => ({ url, status: 'failed', reason: TOO_LONG, retry: false }));
    const fail = (list: BulkLink[], reason: string, unsure = false) =>
      outcomes.push(...list.map((l): BulkOutcome => ({ url: l.url, status: 'failed', reason, retry: true, unsure: unsure || l.unsure })));
    let saved: LibraryItem[] = [];
    if (stopped) {
      fail(sent, stopped);
    } else if (sent.length > 0 && (await io.isOffline())) {
      const fresh = sent.filter((l) => !l.unsure).map((l) => l.url);
      if (fresh.length) await io.keep(fresh);
      outcomes.push(...fresh.map((url): BulkOutcome => ({ url, status: 'kept' })));
      fail(sent.filter((l) => l.unsure), OFFLINE);
    } else if (sent.length > 0) {
      try {
        const result = await io.send({
          urls: sent.map((l) => l.url),
          ...(target.folderId ? { folderId: target.folderId } : {}),
          ...(target.tags.length ? { tags: target.tags } : {}),
        });
        // An answer cut off halfway arrives as null, which throws here like a dropped connection.
        outcomes.push(...outcomesOf(sent, result));
        saved = result.saved;
      } catch (err) {
        const failure = requestFailure(err, await io.isOffline());
        fail(sent, failure.reason, failure.unsure);
        if (failure.stop) stopped = failure.reason;
      }
    }
    if (!(await io.onChunk(outcomes, saved))) return;
  }
}

/** Put newer outcomes over older ones, link by link, keeping the order. */
export function mergeOutcomes(before: BulkOutcome[], after: BulkOutcome[]): BulkOutcome[] {
  const next = new Map(after.map((o) => [o.url, o]));
  const merged = before.map((o) => {
    const found = next.get(o.url);
    next.delete(o.url);
    return found ?? o;
  });
  return [...merged, ...next.values()];
}

export const retryable = (outcomes: BulkOutcome[]): BulkLink[] =>
  outcomes.filter((o) => o.status === 'failed' && o.retry).map(({ url, unsure }) => ({ url, unsure }));

/** Nothing left to tell the reader about. */
export const allSaved = (outcomes: BulkOutcome[]) => outcomes.every((o) => o.status === 'saved');

/** One line for the toast and the heading: "Saved 7 links, 2 not saved." */
export function summarize(outcomes: BulkOutcome[]): string {
  const of = (status: BulkOutcome['status']) => outcomes.filter((o) => o.status === status).length;
  const saved = of('saved') + of('unread');
  const kept = of('kept');
  const already = of('already');
  const failed = of('failed');
  const line = [
    saved > 0 ? `Saved ${plural(saved, 'link')}` : '',
    kept > 0 ? `${kept} saved offline` : '',
    already > 0 ? `${already} already in your library` : '',
    failed > 0 ? `${failed} not saved` : '',
  ]
    .filter(Boolean)
    .join(', ');
  return line ? `${line}.` : 'Nothing to save.';
}
