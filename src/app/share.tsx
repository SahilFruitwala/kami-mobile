import { useIncomingShare } from 'expo-sharing';
import { useEffect, useState } from 'react';

import { SaveFlow } from '@/components/save-flow';
import { findUrl } from '@/lib/links';

/** Landing screen for the OS share sheet (expo-sharing routes `…://expo-sharing` here via +native-intent). */
export default function ShareScreen() {
  const { sharedPayloads, clearSharedPayloads } = useIncomingShare();
  // Remember what arrived: the payloads are cleared right away so the next launch doesn't re-save them.
  const [url, setUrl] = useState<string | null | undefined>(undefined);

  if (url === undefined && sharedPayloads.length) setUrl(sharedPayloads.map((p) => findUrl(p.value)).find(Boolean) ?? null);

  useEffect(() => {
    if (sharedPayloads.length) clearSharedPayloads();
  }, [sharedPayloads, clearSharedPayloads]);

  return <SaveFlow url={url} />;
}
