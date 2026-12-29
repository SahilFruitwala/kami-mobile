import { ApiError, NetworkError, isApiError } from '@/lib/api/client';
import { describeError, isAuthError, isTransient } from '@/lib/api/errors';
import { libraryApi } from '@/lib/api/library';
import type { ImageTextResult } from '@/lib/api/types';
import { getMeta, setMeta } from '@/lib/db';
import { applyServerCopy, findItemIdByUrl, getItem } from '@/lib/db/items';
import { itemIdsWithPendingWrites } from '@/lib/db/outbox';
import { canReadImages } from '@/lib/image-text';
import { hasText } from '@/lib/library-item';
import { flushOutbox } from '@/lib/sync/outbox-runner';

/** Reading the text in an article's images. The server does the reading, on its own copy of the article. */

/** The KAMI server is older than this feature. */
export class ImageTextUnsupported extends Error {
  constructor() {
    super("This KAMI server can't read text from images yet.");
    this.name = 'ImageTextUnsupported';
  }
}

/** The server doesn't have the article's text yet, so there was nothing for it to read. */
class NotUploaded extends Error {}

/** Read one article's images and take the new text. Tags, notes and highlights here stay as they are. Throws on failure. */
export async function readImageText(id: string): Promise<ImageTextResult['status']> {
  await flushOutbox();
  let res: ImageTextResult | null;
  try {
    res = await libraryApi.readImageText(id);
  } catch (e) {
    // Two reasons for a 404: no such article, or no such endpoint.
    if (isApiError(e, 405) || (isApiError(e, 404) && (await libraryApi.items.get(id)))) throw new ImageTextUnsupported();
    if (isApiError(e, 404) && (await itemIdsWithPendingWrites()).has(id)) throw new NotUploaded();
    throw e;
  }
  if (!res?.item) throw new ImageTextUnsupported();
  if (!hasText(res.item.contentHtml)) throw new NotUploaded();
  await applyServerCopy(id, res.item);
  return res.status;
}

/** What to tell the reader afterwards. Same words as the web. */
export const imageTextMessage = (status: ImageTextResult['status']) =>
  status === 'partial'
    ? 'More images to go. Press the button again.'
    : status === 'none'
      ? 'No readable text found in these images'
      : 'Added the text from the images';

export function imageTextError(err: unknown): string {
  if (err instanceof ImageTextUnsupported) return err.message;
  // These say what to do about it; anything else is just another try.
  if (err instanceof NetworkError || isAuthError(err) || (err instanceof ApiError && err.status === 429)) return describeError(err);
  return "Couldn't read the images. Try again.";
}

/* ---------- asked for while saving, but the server couldn't do it then ---------- */

// Article addresses, because an article can get another id when it reaches the server. Wiped on sign-out with the rest.
const WANTED = 'imageTextWanted';

const wanted = async () => JSON.parse((await getMeta(WANTED)) ?? '[]') as string[];

/** Read this article's images once it is in the library with its text. */
export async function wantImageText(url: string) {
  await setMeta(WANTED, JSON.stringify([...new Set([...(await wanted()), url])]));
}

const forget = async (url: string) => setMeta(WANTED, JSON.stringify((await wanted()).filter((u) => u !== url)));

/** Ids of the articles above that are still without their text. */
export async function wantedWithoutText(): Promise<string[]> {
  const ids: string[] = [];
  for (const url of await wanted()) {
    const id = await findItemIdByUrl(url);
    if (id && !(await getItem(id))?.contentHtml) ids.push(id);
  }
  return ids;
}

async function readWanted() {
  for (const url of await wanted()) {
    const id = await findItemIdByUrl(url);
    const item = id ? await getItem(id) : null;
    if (item && !item.contentHtml) continue; // still waiting for its text
    if (item && canReadImages(item.contentHtml)) {
      try {
        await readImageText(item.id);
      } catch (e) {
        if (e instanceof NotUploaded || isTransient(e) || isAuthError(e)) return; // the next pass tries again
      }
    }
    await forget(url);
  }
}

let running: Promise<void> | null = null;

/** Go through what `wantImageText` collected. Never throws; whatever can't be done now stays for the next pass. */
export function readWantedImages(): Promise<void> {
  running ??= readWanted()
    .catch(() => undefined)
    .finally(() => {
      running = null;
    });
  return running;
}
