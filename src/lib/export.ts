import { fetch } from 'expo/fetch';
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import { API_URL, ApiError, authHeaders } from '@/lib/api/client';
import { feedsApi } from '@/lib/api/feeds';
import { libraryApi } from '@/lib/api/library';

const stamp = () => new Date().toISOString().slice(0, 10);

/** Write `contents` to a cache file and open the share sheet for it. */
async function shareFile(name: string, contents: string, mimeType: string, UTI: string) {
  const file = new File(Paths.cache, name);
  file.create({ overwrite: true });
  file.write(contents);
  await Sharing.shareAsync(file.uri, { mimeType, UTI, dialogTitle: name });
}

/** Full server snapshot (articles with bodies, folders) as JSON — the same data the web export gives. */
export async function exportLibrary() {
  const snapshot = await libraryApi.export();
  await shareFile(`kami-library-${stamp()}.json`, JSON.stringify(snapshot, null, 2), 'application/json', 'public.json');
}

/** Subscriptions as OPML (served as XML, so fetched directly rather than through the JSON client). */
export async function exportOpml() {
  const res = await fetch(`${API_URL}${feedsApi.exportOpmlUrl}`, { headers: await authHeaders({ accept: 'text/x-opml, application/xml, text/xml' }) });
  if (!res.ok) throw new ApiError(res.status, `Export failed (${res.status}).`);
  await shareFile(`kami-feeds-${stamp()}.opml`, await res.text(), 'text/x-opml', 'public.xml');
}

/** Pick an OPML file and subscribe to its feeds. Null when the picker was cancelled. */
export async function importOpml(): Promise<{ added: number; skipped: number } | null> {
  const picked = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
  if (picked.canceled || !picked.assets[0]) return null;
  const opml = await new File(picked.assets[0].uri).text();
  return feedsApi.importOpml(opml);
}
