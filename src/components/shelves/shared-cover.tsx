import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Cover } from '@/components/cover';
import { API_URL, authHeaders } from '@/lib/api/client';
import { sharedImageUrl } from '@/lib/shelf-sharing';

type Props = { item: { title: string; imageUrl: string | null }; width: number; dimmed?: boolean };

/**
 * A cover on a shared shelf, loaded through KAMI's signed-in image proxy: someone else may have typed
 * the address in, and must not learn who looks. Kept in memory only. Until it loads (or if it can't),
 * the title's first letter shows.
 */
export function SharedCover({ item, width, dimmed }: Props) {
  const uri = sharedImageUrl(item.imageUrl, API_URL);
  const [authorization, setAuthorization] = useState<string | null>(null);

  useEffect(() => {
    if (!uri) return;
    let live = true;
    authHeaders()
      .then((h) => live && setAuthorization(h.authorization ?? null))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [uri]);

  return (
    <View>
      <Cover item={{ title: item.title, imageUrl: null }} width={width} dimmed={dimmed} />
      {uri && authorization ? (
        <Image
          source={{ uri, headers: { authorization } }}
          cachePolicy="memory"
          style={[StyleSheet.absoluteFill, styles.image, dimmed && styles.dimmed]}
          contentFit="cover"
          accessibilityLabel={`Cover of ${item.title}`}
          transition={150}
        />
      ) : null}
    </View>
  );
}

/** A shelf cover. iOS refuses pictures on plain http addresses, so those go through KAMI's proxy too. */
export function ShelfCover({ shared, ...props }: Props & { shared: boolean }) {
  const proxied = shared || (!!API_URL && /^http:/i.test(props.item.imageUrl ?? ''));
  return proxied ? <SharedCover {...props} /> : <Cover {...props} />;
}

const styles = StyleSheet.create({ image: { borderRadius: 4 }, dimmed: { opacity: 0.6 } });
