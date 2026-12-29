import { LegendList } from '@legendapp/list/react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ArticleRow } from '@/components/article-row';
import { ArticleRowSkeleton } from '@/components/skeleton';
import { ThemedText } from '@/components/themed-text';
import { showToast } from '@/components/toast';
import { Button, Chip, ChipRow, Empty, Field, IconButton, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useCollectionLists } from '@/hooks/use-collections';
import { useItems } from '@/hooks/use-library';
import { addToCollection } from '@/lib/collection-actions';
import { COLLECTION_LIMITS } from '@/lib/collections';
import { plural } from '@/lib/format';

/** Pick articles for the collection `to`: tap them in the order to read them. */
export default function AddArticlesScreen() {
  const { to } = useLocalSearchParams<{ to: string }>();
  const { data: collections } = useCollectionLists();
  const collection = collections?.find((c) => c.id === to);
  const [view, setView] = useState<'inbox' | 'archive'>('inbox');
  const [query, setQuery] = useState('');
  const { data: items, error } = useItems({ view, query });
  /** In the order they were picked. */
  const [picked, setPicked] = useState<readonly string[]>([]);

  const choices = useMemo(() => {
    const inIt = new Set(collection?.articleIds);
    return items?.filter((i) => !inIt.has(i.id));
  }, [items, collection?.articleIds]);

  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  const add = async () => {
    const { added, full } = await addToCollection(to, picked);
    router.back();
    showToast(full ? `A collection holds up to ${COLLECTION_LIMITS.items} articles.` : `Added ${plural(added, 'article')}`);
  };

  return (
    <Screen title="Add articles" right={<IconButton name="close" label="Close" onPress={() => router.back()} />}>
      <View style={styles.pad}>
        {collection ? (
          <ThemedText type="small" themeColor="textSecondary">
            Tap the articles you want in {collection.name}, in the order you want to read them.
          </ThemedText>
        ) : null}
        <Field placeholder="Search saved articles" value={query} onChangeText={setQuery} clearButtonMode="while-editing" />
      </View>
      <ChipRow>
        <Chip label="Inbox" selected={view === 'inbox'} onPress={() => setView('inbox')} />
        <Chip label="Archive" selected={view === 'archive'} onPress={() => setView('archive')} />
      </ChipRow>
      <LegendList
        data={choices ?? []}
        keyExtractor={(a) => a.id}
        estimatedItemSize={96}
        recycleItems
        extraData={picked}
        style={styles.flex}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={choices?.length ? undefined : styles.grow}
        ListEmptyComponent={
          choices ? (
            <Empty
              icon="library-outline"
              title={query ? 'No matches' : 'Nothing to add'}
              hint={query ? 'Try a different search.' : 'Everything here is already in this collection.'}
            />
          ) : error ? (
            <Empty icon="alert-circle-outline" title="Could not load your library" hint={error.message} />
          ) : (
            <ArticleRowSkeleton />
          )
        }
        renderItem={({ item }) => (
          <ArticleRow article={item} selecting selected={picked.includes(item.id)} onPress={() => toggle(item.id)} onLongPress={() => toggle(item.id)} />
        )}
      />
      <View style={styles.footer}>
        <Button
          label={picked.length ? `Add ${plural(picked.length, 'article')}` : 'Pick articles'}
          disabled={!picked.length || !collection}
          onPress={() => void add()}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  grow: { flexGrow: 1 },
  pad: { paddingHorizontal: Spacing.three, gap: Spacing.two },
  footer: { padding: Spacing.three, paddingBottom: Spacing.five },
});
