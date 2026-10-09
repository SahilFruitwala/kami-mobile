import { useLocalSearchParams } from 'expo-router';

import { SaveFlow } from '@/components/save-flow';
import { findUrl } from '@/lib/links';

/** `kamimobile://save?url=…` — save a link from another app or a shortcut. */
export default function SaveScreen() {
  const { url } = useLocalSearchParams<{ url?: string }>();
  return <SaveFlow url={findUrl(url)} />;
}
