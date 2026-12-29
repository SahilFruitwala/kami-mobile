import { StyleSheet, View } from 'react-native';

import { BarButton } from '@/components/reader/bar-button';
import type { LocalItem } from '@/lib/db/items';
import { setFavorited } from '@/lib/library-actions';

/** Listen control shared by the header and the focus dock. */
export type ListenButton = { icon: 'headset-outline' | 'stop-circle-outline'; label: string; active: boolean; onPress: () => void };

type Props = {
  item: LocalItem;
  listen: ListenButton;
  gistOpen: boolean;
  onBack: () => void;
  /** Absent when the article has no contents list. */
  onContents?: () => void;
  /** Absent while there is no text to read. */
  onFocus?: () => void;
  /** Absent when the server has no AI. */
  onGist?: () => void;
  onTypography: () => void;
  onDetails: () => void;
};

/**
 * The reader's top bar. At most eight 44pt buttons, which is all a 360pt-wide phone can hold, so
 * new article actions belong in the Details sheet (as Archive does).
 */
export function ReaderHeader({ item, listen, gistOpen, onBack, onContents, onFocus, onGist, onTypography, onDetails }: Props) {
  return (
    <View style={styles.bar}>
      <BarButton name="chevron-back" label="Back" onPress={onBack} />
      <View style={styles.right}>
        {onContents ? <BarButton name="list-outline" label="Contents" onPress={onContents} /> : null}
        {onFocus ? <BarButton name="eye-outline" label="Focus" onPress={onFocus} /> : null}
        <BarButton name={listen.icon} label={listen.label} active={listen.active} onPress={listen.onPress} />
        {onGist ? <BarButton name="sparkles-outline" label="Gist" active={gistOpen} onPress={onGist} /> : null}
        <BarButton
          name={item.favorited ? 'star' : 'star-outline'}
          label={item.favorited ? 'Unfavorite' : 'Favorite'}
          active={item.favorited}
          onPress={() => void setFavorited([item.id], !item.favorited)}
        />
        <BarButton name="text-outline" label="Typography" onPress={onTypography} />
        <BarButton name="ellipsis-horizontal" label="Details" onPress={onDetails} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 4 },
  right: { flexDirection: 'row', alignItems: 'center' },
});
