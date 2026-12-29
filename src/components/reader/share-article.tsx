import { Platform, Share } from 'react-native';

import { Button } from '@/components/ui';
import type { LocalItem } from '@/lib/db/items';

/** The system share sheet with the article's title and link, as the web shares them. */
export function ShareArticle({ item, onClose }: { item: LocalItem; onClose: () => void }) {
  const share = async () => {
    const { title } = item;
    const url = item.canonicalUrl || item.url;
    try {
      // Android shares only the message, so the link goes in it.
      await Share.share(Platform.OS === 'android' ? { title, message: `${title}\n${url}` } : { title, message: title, url }, { subject: title, dialogTitle: title });
    } catch {
      return; // Dismissed in a browser, which reports that as an error.
    }
    // Only now: on iOS, closing this sheet would take the share sheet with it.
    onClose();
  };
  return <Button label="Share" kind="plain" icon="share-outline" onPress={() => void share()} />;
}
