import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { AccessibilityInfo, Alert, FlatList, StyleSheet, View } from 'react-native';

import { CollectionRow } from '@/components/collections/collection-row';
import { ArticleRowSkeleton } from '@/components/skeleton';
import { ThemedText } from '@/components/themed-text';
import { showToast } from '@/components/toast';
import { Button, Empty, Field, Notice, Sheet } from '@/components/ui';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useCollection, type CollectionPlan } from '@/hooks/use-collections';
import { deleteCollection, moveInCollection, removeFromCollection, renameCollection, setUpNext } from '@/lib/collection-actions';
import { COLLECTION_LIMITS } from '@/lib/collections';
import type { ItemSummary } from '@/lib/db/items';
import { formatMinutes, plural } from '@/lib/format';

/** One collection: its order, and everything that can be done to it. */
export default function CollectionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: plan, error } = useCollection(id);
  // Deleted from here: keep showing it while the screen slides away.
  const [leaving, setLeaving] = useState<CollectionPlan | null>(null);
  const shown = plan ?? leaving;
  if (shown) return <CollectionView plan={shown} onDelete={() => setLeaving(shown)} />;
  if (error) return <Empty icon="alert-circle-outline" title="Could not load this collection" hint={error.message} />;
  if (plan === undefined) return <ArticleRowSkeleton />;
  return (
    <View style={styles.missing}>
      <Empty icon="albums-outline" title="Not here" hint="This collection may have been deleted. Its articles are still in your library." />
      <Button label="All collections" kind="plain" onPress={() => router.dismissTo('/collections')} />
    </View>
  );
}

function CollectionView({ plan, onDelete }: { plan: CollectionPlan; onDelete: () => void }) {
  const { collection, rows, unread, loading, minutes } = plan;
  const { id, name, isUpNext } = collection;
  const [draft, setDraft] = useState<string | null>(null);
  const [reordering, setReordering] = useState(false);

  const remove = () =>
    Alert.alert(
      `Delete “${name}”?`,
      isUpNext ? 'The articles stay in your library, and nothing leads it until you choose another.' : 'The articles stay in your library.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete collection',
          style: 'destructive',
          onPress: () => {
            onDelete();
            router.back();
            void deleteCollection(id);
            showToast(`Deleted “${name}”`);
          },
        },
      ],
    );

  const saveName = () => {
    if (!draft?.trim()) return;
    void renameCollection(id, draft);
    setDraft(null);
  };

  const takeOut = async (item: ItemSummary) => {
    const putBack = await removeFromCollection(id, item.id);
    showToast('Taken out of this collection', { label: 'Undo', onPress: () => void putBack() });
  };

  /** Move to `to` in the list as shown. */
  const move = (item: ItemSummary, to: number) => {
    const others = rows.map((r) => r.id).filter((x) => x !== item.id);
    void moveInCollection(id, item.id, [...others.slice(0, to).reverse(), null]);
    AccessibilityInfo.announceForAccessibility(`${item.title} moved to position ${to + 1} of ${rows.length}.`);
  };

  const stats =
    loading > 0
      ? plural(rows.length, 'article')
      : [`${unread.length} to read`, `${rows.length - unread.length} read`, ...(unread.length ? [`${formatMinutes(minutes)} to go`] : [])].join(' · ');

  return (
    <>
      <FlatList
        data={rows}
        keyExtractor={(r) => r.id}
        extraData={reordering}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={styles.content}
        ListHeaderComponent={
          <View style={styles.header}>
            <ThemedText type="title" accessibilityRole="header">
              {name}
            </ThemedText>
            {rows.length ? (
              <ThemedText type="small" themeColor="textSecondary">
                {stats}
              </ThemedText>
            ) : null}
            <View style={styles.actions}>
              <Button
                label={isUpNext ? 'Up Next' : 'Make Up Next'}
                kind={isUpNext ? 'primary' : 'plain'}
                icon={isUpNext ? 'checkmark' : 'home-outline'}
                onPress={() => {
                  void setUpNext(id, !isUpNext);
                  showToast(isUpNext ? 'Your Library shows your newest saves' : `“${name}” leads your Library`);
                }}
              />
              <Button label="Add articles" kind="plain" icon="add" onPress={() => router.push({ pathname: '/collections/add', params: { to: id } })} />
              {rows.length > 1 || reordering ? (
                <Button
                  label={reordering ? 'Done' : 'Reorder'}
                  kind={reordering ? 'primary' : 'plain'}
                  icon={reordering ? 'checkmark' : 'swap-vertical-outline'}
                  onPress={() => setReordering((v) => !v)}
                />
              ) : null}
              <Button label="Rename" kind="plain" icon="create-outline" onPress={() => setDraft(name)} />
              <Button label="Delete" kind="danger" icon="trash-outline" onPress={remove} />
            </View>
            {loading > 0 ? <Notice icon="cloud-download-outline" text="Older articles are still arriving." /> : null}
            {rows.length && !loading && !unread.length ? <ThemedText themeColor="textSecondary">You have read everything here.</ThemedText> : null}
          </View>
        }
        ListEmptyComponent={
          <Empty icon="albums-outline" title="Nothing in it yet" hint="Add articles from your library, or from an article’s details while you read it." />
        }
        renderItem={({ item: row, index }) => (
          <CollectionRow item={row.item} index={index} count={rows.length} reordering={reordering} onMove={move} onRemove={(item) => void takeOut(item)} />
        )}
      />
      <Sheet visible={draft !== null} onClose={() => setDraft(null)} title="Rename collection">
        <Field
          accessibilityLabel="Collection name"
          value={draft ?? ''}
          onChangeText={setDraft}
          autoFocus
          selectTextOnFocus
          autoCapitalize="sentences"
          onSubmitEditing={saveName}
          returnKeyType="done"
          maxLength={COLLECTION_LIMITS.name}
        />
        <Button label="Save" onPress={saveName} disabled={!draft?.trim()} />
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  missing: { flex: 1, padding: Spacing.three },
  content: { flexGrow: 1, paddingBottom: Spacing.six, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center' },
  header: { padding: Spacing.three, gap: Spacing.two },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, paddingTop: Spacing.one },
});
