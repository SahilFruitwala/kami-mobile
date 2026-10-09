import { fetch } from 'expo/fetch';
import * as Crypto from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';

import { API_URL, authHeaders } from '@/lib/api/client';

const MAX_BYTES = 8 * 1024 * 1024;
/** Images saved per article when it is saved for offline reading. */
const PREFETCH_LIMIT = 30;

/**
 * Article images for the reader.
 *
 * The reader's web page can't attach the session token the KAMI image proxy needs, and can't read
 * images offline, so the native side downloads them and hands them over as data URLs. Every image
 * that passes through here is also kept on disk, so an article opened (or saved) once keeps its
 * pictures with no connection.
 */

const dir = () => new Directory(Paths.document, 'reader-images');

async function cacheFile(url: string): Promise<File> {
  const key = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, url);
  return new File(dir(), key);
}

const isOwnApi = (url: string) => !!API_URL && url.startsWith(`${API_URL}/`);

// A long article asks for all its images at once; keep a few downloads in flight at a time.
const MAX_PARALLEL = 4;
let active = 0;
const waiting: (() => void)[] = [];
async function slot<T>(fn: () => Promise<T>): Promise<T> {
  if (active >= MAX_PARALLEL) await new Promise<void>((resolve) => waiting.push(resolve));
  active++;
  try {
    return await fn();
  } finally {
    active--;
    waiting.shift()?.();
  }
}

/** Download one image as a data URL. The session token goes only to KAMI's own server. */
const download = (url: string) => slot(() => fetchDataUrl(url));

async function fetchDataUrl(url: string): Promise<string | null> {
  try {
    const headers = isOwnApi(url) ? await authHeaders({ accept: 'image/*' }) : { accept: 'image/*' };
    const res = await fetch(url, { headers });
    const type = res.headers.get('content-type') ?? '';
    if (!res.ok || !type.startsWith('image/')) return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.length > MAX_BYTES) return null;
    let binary = '';
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return `data:${type};base64,${btoa(binary)}`;
  } catch {
    return null;
  }
}

async function readCached(url: string): Promise<string | null> {
  try {
    const file = await cacheFile(url);
    return file.exists ? await file.text() : null;
  } catch {
    return null;
  }
}

async function store(url: string, dataUrl: string) {
  try {
    const d = dir();
    if (!d.exists) d.create({ intermediates: true, idempotent: true });
    const file = await cacheFile(url);
    file.create({ overwrite: true });
    file.write(dataUrl);
  } catch {
    // Out of space or similar: the image still shows this time.
  }
}

/** An image for the reader: from disk when we have it, else downloaded (and kept). Null when unavailable. */
export async function readerImage(url: string): Promise<string | null> {
  const cached = await readCached(url);
  if (cached) return cached;
  const data = await download(url);
  if (data) await store(url, data);
  return data;
}

/** Remote image URLs in an article body, made absolute against the article (and the API for proxy paths). */
export function imageUrls(html: string, articleUrl: string): string[] {
  const urls = new Set<string>();
  for (const m of html.matchAll(/<img\b[^>]*?\s(?:data-src|src)\s*=\s*(["'])(.*?)\1/gi)) {
    const raw = m[2].replace(/&amp;/g, '&').trim();
    if (!raw || raw.startsWith('data:')) continue;
    try {
      const abs = raw.startsWith('/api/') && API_URL ? `${API_URL}${raw}` : new URL(raw, articleUrl).href;
      if (/^https?:/i.test(abs)) urls.add(abs);
    } catch {
      // not a usable URL
    }
  }
  return [...urls];
}

async function prefetch(html: string, articleUrl: string) {
  for (const url of imageUrls(html, articleUrl).slice(0, PREFETCH_LIMIT)) {
    if (await readCached(url)) continue;
    const data = await download(url);
    if (data) await store(url, data);
  }
}

let queue: Promise<void> = Promise.resolve();

/** Save an article's images to disk in the background (best effort; articles are handled one after another). */
export function prefetchArticleImages(html: string, articleUrl: string) {
  if (!html) return;
  queue = queue.then(() => prefetch(html, articleUrl)).catch(() => undefined);
}

/** Disk space the saved images take, in bytes. */
export function imageCacheSize(): number {
  try {
    const d = dir();
    return d.exists ? (d.size ?? 0) : 0;
  } catch {
    return 0;
  }
}

/** Drop every saved image (sign-out, "Clear saved images"). */
export function clearImageCache() {
  try {
    const d = dir();
    if (d.exists) d.delete();
  } catch {
    // nothing to clear
  }
}
