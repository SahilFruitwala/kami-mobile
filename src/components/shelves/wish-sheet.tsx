import * as WebBrowser from 'expo-web-browser';
import { View, StyleSheet } from 'react-native';

import { Cover } from '@/components/cover';
import { ThemedText } from '@/components/themed-text';
import { Button, Sheet } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useShelfItemActions } from '@/hooks/use-shelf-item-actions';
import { useShelfDetail } from '@/hooks/use-shelves';
import { describeError } from '@/lib/api/errors';
import { httpUrl, statusText } from '@/lib/shelves';

import { SharedCover } from './shared-cover';
import { SharedItemNote } from './shared-shelf-parts';

/** `sharedShelf`: the name of the shared shelf the wish is on, if it is on one. */
type Props = { id: string | null; sharedShelf?: string; onClose: () => void };

/** A wish: its price, notes and link, and on a shared shelf who added it. Wishes have no page of their own. */
export function WishSheet({ id, sharedShelf, onClose }: Props) {
  return (
    <Sheet visible={id != null} onClose={onClose} title="Wish">
      {id != null ? <Wish id={id} sharedShelf={sharedShelf} onClose={onClose} /> : null}
    </Sheet>
  );
}

function Wish({ id, sharedShelf, onClose }: Props & { id: string }) {
  const { data: detail, isPending, error, refetch } = useShelfDetail('wishlist', id);
  const actions = useShelfItemActions('wishlist', sharedShelf);

  if (isPending) return <ThemedText themeColor="textSecondary">Loading…</ThemedText>;
  if (error && !detail) {
    return (
      <>
        <ThemedText themeColor="textSecondary">{describeError(error)}</ThemedText>
        <Button label="Try again" kind="plain" onPress={() => void refetch()} />
      </>
    );
  }
  if (detail?.type !== 'wishlist') {
    return (
      <ThemedText themeColor="textSecondary">
        {sharedShelf ? 'This wish was removed, or the shelf isn’t shared with you any more.' : 'This wish was removed.'}
      </ThemedText>
    );
  }

  const { item, shelf } = detail;
  const Art = shelf ? SharedCover : Cover;
  const done = item.status === 'done';
  const link = httpUrl(item.link);
  const busy = actions.isBusy(item.id);
  return (
    <>
      <View style={styles.head}>
        <Art item={item} width={72} />
        <View style={styles.text}>
          <ThemedText type="heading">{item.title}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {[statusText('wishlist', item.status), item.price, item.source].filter(Boolean).join(' · ')}
          </ThemedText>
        </View>
      </View>
      {shelf ? <SharedItemNote shelf={shelf} /> : null}
      {item.description ? <ThemedText type="small">{item.description}</ThemedText> : null}
      {item.notes ? <ThemedText type="serif">{item.notes}</ThemedText> : null}
      {link ? <Button icon="open-outline" kind="plain" label="Open reference" onPress={() => void WebBrowser.openBrowserAsync(link)} /> : null}
      <Button label={done ? actions.labels.markTry : actions.labels.markDone} disabled={busy} onPress={() => actions.setDone(item, !done)} />
      <Button icon="trash-outline" kind="danger" label="Remove" disabled={busy} onPress={() => actions.remove(item, onClose)} />
    </>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', gap: Spacing.three },
  text: { flex: 1, gap: Spacing.one },
});
