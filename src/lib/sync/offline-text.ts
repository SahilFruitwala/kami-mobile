import { ApiError } from '@/lib/api/client';
import { libraryApi } from '@/lib/api/library';
import type { LibraryItem } from '@/lib/api/types';
import { getMeta } from '@/lib/db';
import { fillMissingText, idsMissingText } from '@/lib/db/items';
import { hasText } from '@/lib/library-item';

/**
 * Library pages leave out the article text, so after a sync it is fetched here, a few articles at a time,
 * to make the whole library readable offline. Pictures are kept when an article is saved or opened.
 */

const AT_ONCE = 4;

// The server had no text for these, or could not send it: don't ask again until the next launch.
const skip = new Set<string>();
let running: string | null = null;

/** Offline, signed out or told to slow down: asking for the next article would fail the same way. */
const stopsAll = (e: unknown) => !(e instanceof ApiError) || e.status === 401 || e.status === 429;

/** Fetch the text of every article that has none on this device. Best effort: what is left waits for the next sync. */
export async function downloadMissingText(userId: string): Promise<void> {
  if (running === userId) return;
  running = userId;
  // The account can change while an answer is on its way; its articles are gone from here then.
  const current = async () => running === userId && (await getMeta('userId')) === userId;
  try {
    // Asked again at the end, for articles a sync added meanwhile.
    for (;;) {
      const ids = (await idsMissingText()).filter((id) => !skip.has(id));
      if (!ids.length) return;
      for (let at = 0; at < ids.length; at += AT_ONCE) {
        if (!(await current())) return;
        const batch = ids.slice(at, at + AT_ONCE);
        const answers = await Promise.allSettled(batch.map((id) => libraryApi.items.get(id)));
        const got: LibraryItem[] = [];
        let failed = 0;
        let stop = false;
        answers.forEach((a, i) => {
          if (a.status === 'fulfilled') {
            if (a.value && a.value.id === batch[i] && hasText(a.value.contentHtml)) got.push(a.value);
            else skip.add(batch[i]);
          } else if (stopsAll(a.reason)) stop = true;
          else {
            failed += 1;
            skip.add(batch[i]);
          }
        });
        if (await current()) await fillMissingText(got);
        // A server that fails a whole batch is down, not short of one article.
        if (stop || (batch.length > 1 && failed === batch.length)) {
          if (failed === batch.length) for (const id of batch) skip.delete(id);
          return;
        }
      }
    }
  } finally {
    if (running === userId) running = null;
  }
}
