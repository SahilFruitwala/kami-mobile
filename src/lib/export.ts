import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import { libraryApi } from '@/lib/api/library';
import type { LibrarySnapshot } from '@/lib/api/types';
import { toLibraryJson, toOPML, toVaultCsv } from '@/lib/library-file';
import { listLibrary } from '@/lib/library-merge';

const stamp = () => new Date().toISOString().slice(0, 10);

/** Write `contents` to a cache file and open the share sheet for it. */
export async function shareFile(name: string, contents: string, mimeType: string, UTI: string) {
  const file = new File(Paths.cache, name);
  file.create({ overwrite: true });
  file.write(contents);
  await Sharing.shareAsync(file.uri, { mimeType, UTI, dialogTitle: name });
}

/** Full server snapshot (articles with bodies, folders, collections) as JSON — the same file the web export gives. */
export async function exportLibrary() {
  const snapshot: LibrarySnapshot & { collections?: unknown[] } = await libraryApi.export();
  await shareFile(`kami-library-${stamp()}.json`, toLibraryJson(snapshot.library, snapshot.folders, snapshot.collections), 'application/json', 'public.json');
}

/** Every article's link, for RSS readers and other apps. Built from the copy on this device. */
export async function exportOpml() {
  await shareFile(`kami-library-${stamp()}.opml`, toOPML(await listLibrary()), 'text/xml', 'public.xml');
}

/** Every highlight with its article. Returns false (and shares nothing) when there are none. */
export async function exportVaultCsv(): Promise<boolean> {
  const library = (await listLibrary()).filter((row) => row.highlights.length);
  if (!library.length) return false;
  await shareFile(`highlight-vault-${stamp()}.csv`, toVaultCsv(library), 'text/csv', 'public.comma-separated-values-text');
  return true;
}
