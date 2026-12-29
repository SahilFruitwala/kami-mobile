import type { LibraryItemPatch } from '@/lib/api/library';
import { HIGHLIGHT_NOTE_MAX } from '@/lib/api/types';
import { moveCollectionPlaces } from '@/lib/collection-hooks';
import { getDb } from '@/lib/db';
import { deleteItemsLocal, listItems, patchItemsLocal, type ItemSummary } from '@/lib/db/items';
import { enqueueAll } from '@/lib/db/outbox';
import { MAX_HIGHLIGHTS, MAX_TAGS } from '@/lib/item-ops';
import { findDuplicateGroups } from '@/lib/library-file';
import { normalizeTag } from '@/lib/links';
import { flushOutbox } from '@/lib/sync/outbox-runner';

/** Finding and merging duplicate articles (web: Settings → Data → Possible duplicates). */

// Web `LIBRARY_LIMITS`: the server refuses a patch that is over them.
const NOTE_MAX = 2000;
const HIGHLIGHT_TEXT_MAX = 800;

/** The whole library without article bodies, newest first. */
export async function listLibrary(): Promise<ItemSummary[]> {
  const [inbox, archive] = await Promise.all([listItems({ view: 'inbox' }), listItems({ view: 'archive' })]);
  return [...inbox, ...archive].sort((a, b) => b.savedAt - a.savedAt);
}

export const listDuplicateGroups = async () => findDuplicateGroups(await listLibrary());

export async function countDuplicateGroups(): Promise<number> {
  const db = await getDb();
  return findDuplicateGroups(await db.getAllAsync<{ url: string; title: string }>('SELECT url, title FROM items')).length;
}

/** Only a link was saved: no text on this device or the server (which gives such a row this excerpt). */
const isLinkOnly = (row: ItemSummary) => row.wordCount === 0 || row.excerpt.startsWith('Saved as a link.');

type Merged = Pick<ItemSummary, 'tags' | 'highlights' | 'favorited' | 'note' | 'folderId'>;

/** What the surviving article holds after taking in `drop` (web `mergeItems`). */
function absorb(keep: Merged, drop: Merged): Merged {
  const tags = [...keep.tags];
  for (const t of drop.tags) {
    const clean = normalizeTag(t);
    if (clean && !tags.some((x) => x.toLowerCase() === clean.toLowerCase())) tags.push(clean);
  }
  const seen = new Set(keep.highlights.map((h) => h.text));
  const highlights = [...keep.highlights];
  for (const h of drop.highlights) {
    if (seen.has(h.text)) continue;
    seen.add(h.text);
    highlights.push(h);
  }
  highlights.sort((a, b) => b.createdAt - a.createdAt);
  return {
    tags,
    highlights,
    favorited: keep.favorited || drop.favorited,
    note: keep.note || drop.note,
    folderId: keep.folderId ?? drop.folderId,
  };
}

export type MergePlan = {
  keep: ItemSummary;
  drops: ItemSummary[];
  /** The survivor's new values; the same patch goes to SQLite and to the server. */
  patch: Pick<LibraryItemPatch, 'tags' | 'highlights' | 'favorited' | 'note' | 'folderId'>;
  /** What doesn't fit or can't be combined, and so goes with the copies. */
  lost: { tags: number; highlights: number; notes: number };
};

/**
 * Which copy stays and what it takes from the others. The oldest stays, as on the web — unless only a
 * newer copy has the article's text, which a patch can't carry over: then the oldest one with text does.
 */
export function planMerge(group: readonly ItemSummary[]): MergePlan | null {
  if (group.length < 2) return null;
  const oldestFirst = [...group].sort((a, b) => a.savedAt - b.savedAt);
  const keep = oldestFirst.find((row) => !isLinkOnly(row)) ?? oldestFirst[0];
  const drops = oldestFirst.filter((row) => row !== keep);
  const all = drops.reduce<Merged>(absorb, keep);

  // Everything the copies hold, not just what is new to the survivor: a merge that stopped after the
  // local write (app closed) then sends the same patch when it is repeated.
  const patch: MergePlan['patch'] = {};
  if (drops.some((d) => d.tags.length)) patch.tags = all.tags.slice(0, MAX_TAGS);
  if (drops.some((d) => d.highlights.length)) {
    patch.highlights = all.highlights
      .slice(0, MAX_HIGHLIGHTS)
      .map((h) => ({ ...h, text: h.text.slice(0, HIGHLIGHT_TEXT_MAX), note: h.note.slice(0, HIGHLIGHT_NOTE_MAX) }));
  }
  if (drops.some((d) => d.favorited)) patch.favorited = true;
  if (all.note && drops.some((d) => d.note === all.note)) patch.note = all.note.slice(0, NOTE_MAX);
  if (all.folderId && drops.some((d) => d.folderId === all.folderId)) patch.folderId = all.folderId;

  return {
    keep,
    drops,
    patch,
    lost: {
      tags: Math.max(0, all.tags.length - MAX_TAGS),
      highlights: Math.max(0, all.highlights.length - MAX_HIGHLIGHTS),
      notes: new Set(drops.map((d) => d.note).filter((n) => n && n !== all.note)).size,
    },
  };
}

async function hasQueuedWrites(itemId: string): Promise<boolean> {
  const db = await getDb();
  return !!(await db.getFirstAsync('SELECT seq FROM outbox WHERE item_id = ? AND failed = 0 LIMIT 1', itemId));
}

/**
 * Merge the articles with these ids and return how many copies were removed. Works from the rows as
 * they are now, so one deleted since the list was drawn is never the one kept.
 *
 * Order matters: the survivor is updated here first, then its patch and the deletes are queued in one
 * transaction (patch first), and only then do the copies leave this device.
 */
export async function mergeDuplicates(ids: readonly string[]): Promise<number> {
  const plan = planMerge((await listLibrary()).filter((row) => ids.includes(row.id)));
  if (!plan) return 0;
  const { keep, drops, patch } = plan;
  // A patch joins the write already queued for the same article. If that one is being sent right now the
  // addition would be dropped with it, while the deletes still went out.
  if (await hasQueuedWrites(keep.id)) {
    await flushOutbox();
    if (await hasQueuedWrites(keep.id)) throw new Error('The copy to keep has changes that are still syncing. Try again once they are saved.');
  }
  const dropIds = drops.map((d) => d.id);
  await patchItemsLocal([{ id: keep.id, patch }]);
  const collectionOps = await moveCollectionPlaces(dropIds, keep.id);
  await enqueueAll([
    ...(Object.keys(patch).length ? [{ kind: 'item.patch' as const, itemId: keep.id, patch }] : []),
    ...collectionOps,
    ...dropIds.map((itemId) => ({ kind: 'item.delete' as const, itemId, mergedInto: keep.id })),
  ]);
  await deleteItemsLocal(dropIds);
  void flushOutbox();
  return drops.length;
}
