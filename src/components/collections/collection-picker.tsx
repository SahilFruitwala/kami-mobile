import Ionicons from '@expo/vector-icons/Ionicons';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { showToast } from '@/components/toast';
import { Sheet } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useCollectionLists } from '@/hooks/use-collections';
import { useTheme } from '@/hooks/use-theme';
import { addToCollection, removeFromCollection } from '@/lib/collection-actions';
import { COLLECTION_LIMITS, type Collection } from '@/lib/collections';
import { plural } from '@/lib/format';

import { NewCollection } from './new-collection';

const FULL = `A collection holds up to ${COLLECTION_LIMITS.items} articles.`;

/** Every collection as a tappable row; ticked when it has all of `articleIds`. */
function Choices({ articleIds, onPick }: { articleIds: readonly string[]; onPick: (collection: Collection, has: boolean) => void }) {
  const theme = useTheme();
  const { data: collections } = useCollectionLists();
  if (!collections?.length) {
    return collections ? (
      <ThemedText type="small" themeColor="textSecondary">
        No collections yet. Name your first one.
      </ThemedText>
    ) : null;
  }
  return (
    <View style={[styles.group, { backgroundColor: theme.backgroundElement }]}>
      {collections.map((c, i) => {
        const has = articleIds.length > 0 && articleIds.every((id) => c.articleIds.includes(id));
        return (
          <Pressable
            key={c.id}
            accessibilityRole="button"
            accessibilityState={{ selected: has }}
            onPress={() => onPick(c, has)}
            style={({ pressed }) => [
              styles.row,
              i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.border },
              pressed && { backgroundColor: theme.backgroundSelected },
            ]}>
            <Ionicons name={has ? 'checkmark' : 'add'} size={20} color={has ? theme.accent : theme.textSecondary} />
            <ThemedText style={styles.flex}>{c.name}</ThemedText>
            {c.isUpNext ? (
              <ThemedText type="caption" themeColor="textSecondary">
                Up Next
              </ThemedText>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

/** The collections one article is in: tap to add it, tap again to take it out. */
export function ArticleCollections({ articleId }: { articleId: string }) {
  const [full, setFull] = useState(false);
  // Taken out by mistake: tapping again returns the article to its place.
  const putBack = useRef(new Map<string, () => Promise<void>>());

  const add = async (id: string) => setFull((await addToCollection(id, [articleId])).full);

  const pick = async ({ id }: Collection, has: boolean) => {
    if (has) {
      putBack.current.set(id, await removeFromCollection(id, articleId));
      return setFull(false);
    }
    const restore = putBack.current.get(id);
    putBack.current.delete(id);
    await (restore ? restore() : add(id));
  };

  return (
    <View style={styles.section}>
      <ThemedText type="caption" themeColor="textSecondary" accessibilityRole="header">
        COLLECTIONS
      </ThemedText>
      <Choices articleIds={[articleId]} onPick={(c, has) => void pick(c, has)} />
      {full ? (
        <ThemedText type="small" themeColor="danger" accessibilityRole="alert">
          {FULL}
        </ThemedText>
      ) : null}
      <NewCollection onCreated={(id) => void add(id)} />
    </View>
  );
}

/** Pick one collection for several articles, added in the order they were picked. */
export function AddToCollectionSheet({
  visible,
  articleIds,
  onClose,
  onAdded,
}: {
  visible: boolean;
  articleIds: readonly string[];
  onClose: () => void;
  onAdded: () => void;
}) {
  const add = async (id: string, name?: string) => {
    const { added, full } = await addToCollection(id, articleIds);
    onClose();
    onAdded();
    const where = name ? ` to ${name}` : '';
    showToast(full ? FULL : added ? `Added ${plural(added, 'article')}${where}` : `Already in ${name}`);
  };
  return (
    <Sheet visible={visible} onClose={onClose} title="Add to a collection">
      {articleIds.length ? (
        <ThemedText type="small" themeColor="textSecondary">
          {plural(articleIds.length, 'article')} selected.
        </ThemedText>
      ) : null}
      <Choices articleIds={articleIds} onPick={(c) => void add(c.id, c.name)} />
      <NewCollection onCreated={(id) => void add(id)} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  section: { gap: Spacing.two },
  group: { borderRadius: Radius.lg, borderCurve: 'continuous', overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, minHeight: 48, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two },
});
