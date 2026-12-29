import { randomUUID } from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

import { exportFileName, printImageUrls, printPage, type PrintArticle } from '@/lib/article-print';
import { API_URL, isApiError } from '@/lib/api/client';
import { describeError } from '@/lib/api/errors';
import { kindleApi } from '@/lib/api/kindle';
import { getDb } from '@/lib/db';
import { readerImage } from '@/lib/reader-images';

/** One article as a file for the share sheet: an EPUB made by the server, or a PDF made on this device. */

/** Why the server can't work on this article yet, or null when it can: a save stays queued until it is uploaded. */
export async function notOnServer(articleId: string): Promise<string | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ failed: number }>(
    "SELECT failed FROM outbox WHERE item_id = ? AND kind IN ('item.upsert', 'item.text') ORDER BY failed DESC LIMIT 1",
    articleId,
  );
  if (!row) return null;
  return row.failed
    ? 'This article could not be uploaded to your KAMI account. Retry it under Settings → Sync issues first.'
    : 'This article is still waiting to upload to your KAMI account. Try again once this device is online and has synced.';
}

/** One sentence for a failed send or download. */
export function describeExportError(err: unknown): string {
  if (isApiError(err, 404)) return 'Your KAMI account does not have this article. Sync your library, then try again.';
  return describeError(err);
}

/* ---------- temporary files ---------- */

const exportsDir = () => new Directory(Paths.cache, 'article-exports');
/** Android reports the share as done once an app is picked, while that app may still be reading the file. */
const ANDROID_KEEP_MS = 2 * 60_000;

function remove(find: () => File | Directory) {
  try {
    const target = find();
    if (target.exists) target.delete();
  } catch {
    // It is in the cache, so the system can clear it. (The web preview has no file system at all.)
  }
}

let swept = false;
/** Delete files left by an earlier run that was closed before it could. Once per launch. */
export function sweepExports() {
  if (swept) return;
  swept = true;
  remove(exportsDir);
  remove(() => new Directory(Paths.cache, 'Print')); // where expo-print writes
}

/** Have `write` put a file under `name`, open the share sheet for it, then delete it. */
async function shareTemporary(name: string, type: { mimeType: string; UTI: string }, write: (target: File) => void | Promise<void>) {
  sweepExports();
  const dir = new Directory(exportsDir(), randomUUID());
  dir.create({ intermediates: true, idempotent: true });
  let shared = false;
  try {
    const file = new File(dir, name);
    await write(file);
    await Sharing.shareAsync(file.uri, { ...type, dialogTitle: name });
    shared = true;
  } finally {
    if (shared && process.env.EXPO_OS === 'android') setTimeout(() => remove(() => dir), ANDROID_KEEP_MS);
    else remove(() => dir);
  }
}

/* ---------- EPUB ---------- */

export async function shareEpub(article: { id: string; title: string }) {
  const bytes = await kindleApi.epub(article.id);
  await shareTemporary(exportFileName(article.title, 'epub'), { mimeType: 'application/epub+zip', UTI: 'org.idpf.epub-container' }, (file) => file.write(bytes));
}

/* ---------- PDF ---------- */

/** The same limits the web sets on images in an emailed EPUB. */
const MAX_IMAGES = 40;
const MAX_IMAGE_CHARS = 15_000_000;
const IMAGE_BATCH = 4;
const IMAGE_TIMEOUT_MS = 20_000;
const PAGE_MARGIN = 54;

/** One slow picture must not hold up the page. */
async function imageInTime(url: string): Promise<string | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      readerImage(url),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), IMAGE_TIMEOUT_MS);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/** The article's pictures as data URLs, from this device where it has them. In order, so the first ones fit the limit. */
export async function loadPrintImages(urls: readonly string[]): Promise<Map<string, string>> {
  const images = new Map<string, string>();
  const wanted = urls.slice(0, MAX_IMAGES);
  let used = 0;
  for (let i = 0; i < wanted.length && used < MAX_IMAGE_CHARS; i += IMAGE_BATCH) {
    const batch = wanted.slice(i, i + IMAGE_BATCH);
    const loaded = await Promise.all(batch.map(imageInTime));
    loaded.forEach((data, j) => {
      if (!data || used + data.length > MAX_IMAGE_CHARS) return;
      used += data.length;
      images.set(batch[j], data);
    });
  }
  return images;
}

/** Works offline and for articles that aren't uploaded yet: it prints the copy on this device. */
export async function sharePdf(article: PrintArticle) {
  if (!article.contentHtml.trim()) throw new Error('This article has no saved text yet.');
  const images = await loadPrintImages(printImageUrls(article.contentHtml, article.url, API_URL));
  const android = process.env.EXPO_OS === 'android';
  const html = printPage(article, { apiUrl: API_URL, images }, android ? PAGE_MARGIN : 0);
  const margins = { top: PAGE_MARGIN, right: PAGE_MARGIN, bottom: PAGE_MARGIN, left: PAGE_MARGIN };
  const printed = new File((await Print.printToFileAsync({ html, margins })).uri);
  try {
    await shareTemporary(exportFileName(article.title, 'pdf'), { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' }, (file) => printed.copy(file));
  } finally {
    remove(() => printed);
  }
}
