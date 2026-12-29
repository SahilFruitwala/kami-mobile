import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { NewCollection } from '@/components/collections/new-collection';
import { ArticleRowSkeleton } from '@/components/skeleton';
import { ThemedText } from '@/components/themed-text';
import { Empty } from '@/components/ui';
import { MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { useCollections, type CollectionPlan } from '@/hooks/use-collections';
import { useTheme } from '@/hooks/use-theme';
import { plural } from '@/lib/format';

const open = (id: string) => router.push({ pathname: '/collections/[id]', params: { id } });

/** Every collection, with what each would have the reader read next. */
export default function CollectionsScreen() {
  const { data: plans, error } = useCollections();
  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" contentInsetAdjustmentBehavior="automatic">
      <ThemedText type="small" themeColor="textSecondary">
        Reading lists in the order you choose. Make one Up Next and it leads your Library.
      </ThemedText>
      <NewCollection onCreated={open} />
      {plans ? (
        plans.length ? (
          plans.map((p) => <CollectionCard key={p.collection.id} plan={p} />)
        ) : (
          <Empty
            icon="albums-outline"
            title="No collections yet"
            hint="Start one for the weekend, a topic, or the three things you keep meaning to read."
          />
        )
      ) : error ? (
        <Empty icon="alert-circle-outline" title="Could not load your collections" hint={error.message} />
      ) : (
        <ArticleRowSkeleton rows={3} />
      )}
    </ScrollView>
  );
}

function progressOf({ rows, unread, loading }: CollectionPlan) {
  if (rows.length === 0) return 'Empty';
  if (loading > 0) return plural(rows.length, 'article');
  return unread.length === 0 ? 'All read' : `${unread.length} of ${rows.length} left to read`;
}

function CollectionCard({ plan }: { plan: CollectionPlan }) {
  const theme = useTheme();
  const { id, name, isUpNext } = plan.collection;
  const next = plan.next === 'loading' ? null : plan.next;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => open(id)}
      style={({ pressed }) => [styles.card, { backgroundColor: pressed ? theme.backgroundSelected : theme.backgroundElement }]}>
      <View style={styles.head}>
        <ThemedText type="heading" style={styles.flex}>
          {name}
        </ThemedText>
        {isUpNext ? (
          <View style={[styles.badge, { backgroundColor: theme.accent }]}>
            <ThemedText type="caption" style={{ color: theme.onAccent }}>
              Up Next
            </ThemedText>
          </View>
        ) : null}
      </View>
      <ThemedText type="caption" themeColor="textSecondary">
        {progressOf(plan)}
      </ThemedText>
      {next ? (
        <ThemedText type="small" numberOfLines={1}>
          Next: {next.title}
        </ThemedText>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { flexGrow: 1, padding: Spacing.three, gap: Spacing.three, paddingBottom: Spacing.six, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center' },
  card: { borderRadius: Radius.lg, borderCurve: 'continuous', padding: Spacing.three, gap: Spacing.one },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.two },
  badge: { borderRadius: Radius.pill, paddingHorizontal: 10, paddingVertical: 3 },
});
