import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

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
