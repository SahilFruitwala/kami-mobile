import { fetch } from 'expo/fetch';

import { authHeaders } from '@/lib/api/client';

const MAX_BYTES = 8 * 1024 * 1024;

/**
 * Download an image from the KAMI image proxy (it needs the session token, which the reader's web
 * page can't attach) and hand it back as a data URL. Null when it can't be loaded.
 */
export async function fetchImageDataUrl(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, { headers: await authHeaders({ accept: 'image/*' }) });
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
