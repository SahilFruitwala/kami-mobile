import { AppState } from 'react-native';
import * as Network from 'expo-network';

import { API_URL, NetworkError, isApiError } from '@/lib/api/client';
import { collectionsApi, type CollectionsResult } from '@/lib/api/collections';
import { isAuthError } from '@/lib/api/errors';
import { libraryApi } from '@/lib/api/library';
import { isCollectionOp } from '@/lib/collection-ops';
import type { CollectionOp } from '@/lib/collections';
import { adoptFolder, adoptSaved, applyServerCopy, getItem } from '@/lib/db/items';
import {
  claimNext,
  doneSending,
  mergeWaits,
  recordFailure,
  removeOp,
  replaceOp,
  settleCollectionOp,
  waitsOnFailed,
  type OutboxOp,
  type OutboxRow,
} from '@/lib/db/outbox';
import { cleanFolderName, cutHighlight, hasText, isUntouched, splitPatch, textOf } from '@/lib/library-item';

let running = false;
let again = false;

type SaveOp = Extract<OutboxOp, { kind: 'item.upsert' }>;
type DeleteOp = Extract<OutboxOp, { kind: 'item.delete' }>;

/** Have the server keep this link, or return the article it already has there, untouched. Null from a server that can't. */
async function keepLink(url: string) {
  const res = await libraryApi.saveUrl(url, { linkOnly: true }).catch((e: unknown) => {
    if (isApiError(e, 404) || isApiError(e, 405)) return null; // older than this route
    throw e;
  });
  return res?.ok ? res : null;
}

/** Save an article made on this device. Its text, and what the reader did to it, follow as writes of their own. */
async function runSave(seq: number, op: SaveOp) {
  const item = await getItem(op.itemId);
  if (!item) return removeOp(seq); // deleted locally before it was sent
  const kept = await keepLink(item.url);
  if (kept) return adoptSaved(seq, item.id, kept.item, !kept.existed);
  const saved = await libraryApi.items.upsert({ ...item, highlights: item.highlights.map(cutHighlight) });
  await adoptSaved(seq, item.id, saved, saved.id === item.id);
}

async function sendDelete(op: DeleteOp) {
  const kept = op.savedUrl ? await keepLink(op.savedUrl) : null;
  // A 404 (already gone) is handled like any other by `step`.
  if (!kept) return libraryApi.items.remove(op.itemId);
  const { item, existed } = kept;
  // Not a bare link: the account had this article before, or it was opened and read somewhere else.
  if (existed && item.id !== op.itemId && (hasText(item.contentHtml) || !isUntouched(item))) return;
  await libraryApi.items.remove(item.id);
}

async function sendText(id: string) {
  const item = await getItem(id);
  if (!item || !hasText(item.contentHtml)) return;
  const there = await libraryApi.items.get(id);
  if (!there) return; // deleted elsewhere
  // The upload replaces the whole article, so it goes out with the tags, notes and so on the server has right now.
  await applyServerCopy(id, hasText(there.contentHtml) ? there : await libraryApi.items.upsert({ ...there, ...textOf(item) }));
}

/** Send one queued op. Throws on failure; resolves when the server has applied it (or it no longer matters), with what is left of it. */
async function send(op: Exclude<OutboxOp, CollectionOp | SaveOp | { kind: 'folder.add' }>): Promise<OutboxOp | void> {
  switch (op.kind) {
    case 'item.patch': {
      const [patch, rest] = splitPatch(op.patch);
      const ago = patch.archived && op.at !== undefined ? { archivedAgoMs: Math.max(0, Date.now() - op.at) } : {};
      // null = already gone on the server; the local row follows on the next refresh.
      const there = await libraryApi.items.patch(op.itemId, { ...patch, ...ago });
      return rest && there ? { kind: 'item.patch', itemId: op.itemId, patch: rest } : undefined;
    }
    case 'item.text':
      return sendText(op.itemId);
    case 'item.delete':
      return sendDelete(op);
    case 'folder.rename':
      return libraryApi.folders.rename(op.id, cleanFolderName(op.name));
    case 'folder.remove':
      return libraryApi.folders.remove(op.id);
  }
}

/** Why a copy that was merged into another article must not be deleted now, or null when it can go. */
async function mustKeepCopy(seq: number, mergedInto: string): Promise<string | null> {
  // Deleting it now would lose what the other article hasn't received yet.
  if (await mergeWaits(seq, mergedInto)) return 'Waiting for the merged article to save. Retry that one first.';
  if (await libraryApi.items.get(mergedInto)) return null;
  return 'The article this copy was merged into is no longer in your account, so the copy was kept. Discard this change to get it back.';
}

function sendCollectionOp(op: CollectionOp): Promise<CollectionsResult> {
  switch (op.kind) {
    case 'collectionCreate':
      return collectionsApi.create(op.collection);
    case 'collectionPatch':
      return collectionsApi.patch(op.id, op.patch);
    case 'collectionDelete':
      return collectionsApi.remove(op.id);
    case 'collectionAdd':
      return collectionsApi.add(op.id, { articleIds: op.articleIds, after: op.after });
    case 'collectionMove':
      return collectionsApi.move(op.id, op.articleId, op.after);
    case 'collectionRemove':
      return collectionsApi.removeArticle(op.id, op.articleId);
    case 'collectionReplace':
      return collectionsApi.replaceArticle(op.from, op.to);
  }
}

/**
 * Send a collection change and take the server's answer, which carries every collection. Refusals that a retry
 * can't change are settled here; anything else is thrown for `step` to handle like any other write.
 */
async function runCollectionOp(seq: number, op: CollectionOp) {
  const park = (reason: string) => recordFailure(seq, reason, 1);
  if (await waitsOnFailed(seq, op)) return park('Waiting for an earlier change in this list. Retry that one first.');
  try {
    await settleCollectionOp(seq, (await sendCollectionOp(op)).collections);
  } catch (e) {
    // Creating can't miss: the server has no collections at all. Keep the change until it does.
    if (isApiError(e, 404) && op.kind === 'collectionCreate') return park('This KAMI server does not have collections yet.');
    // A limit was reached (50 collections, 500 articles).
    if (isApiError(e, 409)) return park(e.message);
    // Changed or deleted somewhere else: drop the change and show the server's version.
    if (!isApiError(e, 404)) throw e;
    const latest = await collectionsApi.list().catch(() => null);
    await settleCollectionOp(seq, latest?.collections ?? null);
  }
}

const MAX_ATTEMPTS = 5;
let retryTimer: ReturnType<typeof setTimeout> | null = null;

/** Try again later (one timer at a time; an earlier flush trigger simply wins). */
function retryIn(ms: number) {
  if (retryTimer) clearTimeout(retryTimer);
  retryTimer = setTimeout(() => {
    retryTimer = null;
    void flushOutbox();
  }, ms);
}

/** 2s, 4s, 8s … capped at 5 minutes. */
export const backoff = (attempts: number) => Math.min(5 * 60_000, 2_000 * 2 ** Math.max(0, attempts - 1));

async function step(row: OutboxRow): Promise<'continue' | 'stop'> {
  try {
    if (isCollectionOp(row.op)) await runCollectionOp(row.seq, row.op);
    else if (row.op.kind === 'item.upsert') await runSave(row.seq, row.op);
    else if (row.op.kind === 'folder.add') {
      const { id } = row.op;
      await adoptFolder(row.seq, id, await libraryApi.folders.add({ id, name: cleanFolderName(row.op.name) }));
    } else {
      const reason = row.op.kind === 'item.delete' && row.op.mergedInto ? await mustKeepCopy(row.seq, row.op.mergedInto) : null;
      if (reason) {
        await recordFailure(row.seq, reason, 1);
        return 'continue';
      }
      const rest = await send(row.op);
      if (rest) await replaceOp(row.seq, rest);
      else await removeOp(row.seq);
    }
    return 'continue';
  } catch (e) {
    // Rate limited: wait as long as the server asks.
    if (isApiError(e, 429)) {
      retryIn((e.retryAfter ?? 60) * 1000);
      return 'stop';
    }
    // Offline / auth hiccup: the reconnect and foreground triggers bring us back; poll as a fallback.
    if (e instanceof NetworkError || isAuthError(e)) {
      retryIn(30_000);
      return 'stop';
    }
    // 404: already deleted elsewhere (or never there) — nothing left to do.
    if (isApiError(e, 404)) {
      await removeOp(row.seq);
      return 'continue';
    }
    // Server error or rejected op: count it (5 strikes → Sync issues) and back off before the next try,
    // keeping later writes queued behind it so they still apply in order.
    await recordFailure(row.seq, e instanceof Error ? e.message : 'Unknown error', MAX_ATTEMPTS);
    if (row.attempts + 1 >= MAX_ATTEMPTS) return 'continue'; // parked in Sync issues; move on
    retryIn(backoff(row.attempts + 1));
    return 'stop';
  } finally {
    doneSending();
  }
}

/** Replay queued writes in order. Safe to call often; concurrent calls coalesce into one extra pass. */
export async function flushOutbox(): Promise<void> {
  // No backend configured yet: keep everything queued rather than burning retries.
  if (!API_URL) return;
  if (running) {
    again = true;
    return;
  }
  running = true;
  try {
    do {
      again = false;
      const net = await Network.getNetworkStateAsync().catch(() => null);
      if (net && net.isConnected === false) return;
      for (let row = await claimNext(); row; row = await claimNext()) {
        if ((await step(row)) === 'stop') return;
      }
    } while (again);
  } finally {
    running = false;
  }
}

/**
 * Flush on reconnect and when the app returns to the foreground. Call once at startup; returns a cleanup fn.
 * `afterFlush` runs once queued writes are out (e.g. fetching the text of link-only saves).
 */
export function startOutboxTriggers(afterFlush?: () => Promise<void>): () => void {
  const run = () => void flushOutbox().then(() => afterFlush?.()).catch(() => undefined);
  const net = Network.addNetworkStateListener((s) => {
    if (s.isConnected) run();
  });
  const app = AppState.addEventListener('change', (state) => {
    if (state === 'active') run();
  });
  run();
  return () => {
    net.remove();
    app.remove();
  };
}
