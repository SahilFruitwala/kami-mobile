import { useAuth } from '@clerk/expo';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, View } from 'react-native';

import { RequireServer } from '@/components/require-server';
import { ThemedText } from '@/components/themed-text';
import { showToast } from '@/components/toast';
import { Button, Empty, Notice } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useDuplicateGroups } from '@/hooks/use-duplicates';
import { useTheme } from '@/hooks/use-theme';
import { describeError } from '@/lib/api/errors';
import type { ItemSummary } from '@/lib/db/items';
import { plural } from '@/lib/format';
import { mergeDuplicates, planMerge, type MergePlan } from '@/lib/library-merge';
import { syncNow } from '@/lib/sync/bootstrap';

const savedOn = (row: ItemSummary) => new Date(row.savedAt).toLocaleDateString();

/** What the merge keeps and what goes, in plain words. */
function mergeSummary({ keep, drops, lost }: MergePlan): string {
  const lines = [
    `Keeps the copy saved ${savedOn(keep)}${keep.archived ? ', which is in your archive,' : ''} and deletes ${drops.length === 1 ? 'the other one' : `the other ${drops.length}`}.`,
    'It takes on their tags, highlights and favorite, and their folder and note if it has none.',
  ];
  const gone = [
    lost.highlights ? plural(lost.highlights, 'highlight') : '',
    lost.tags ? plural(lost.tags, 'tag') : '',
    lost.notes ? plural(lost.notes, 'note') : '',
  ].filter(Boolean);
  if (gone.length) lines.push(`Not kept: ${gone.join(', ')} that can’t be combined with what is already there.`);
  if (drops.some((d) => d.title !== keep.title)) lines.push('The titles differ, so check that this is the same article.');
  return lines.join('\n\n');
}

/** Articles saved more than once (same address), with a merge for each group. */
export default function DuplicatesScreen() {
  return (
    <RequireServer what="Duplicates">
      <DuplicatesContent />
    </RequireServer>
  );
}

function DuplicatesContent() {
  const theme = useTheme();
  const { userId } = useAuth();
  const { data: groups, error } = useDuplicateGroups();
  const [checking, setChecking] = useState(true);
  const [stale, setStale] = useState(false);
  const [merging, setMerging] = useState(false);

  // Copies may have been deleted on another device: catch up before anything is merged. Offline, the
  // copy on this device will do.
  useEffect(() => {
    let alive = true;
    (userId ? syncNow(userId) : Promise.resolve())
      .catch(() => alive && setStale(true))
      .finally(() => alive && setChecking(false));
    return () => {
      alive = false;
    };
  }, [userId]);

  const merge = async (group: ItemSummary[]) => {
    setMerging(true);
    try {
      const removed = await mergeDuplicates(group.map((row) => row.id));
      showToast(removed ? `Merged ${plural(removed, 'copy', 'copies')}` : 'Nothing left to merge');
    } catch (e) {
      Alert.alert('Could not merge', describeError(e));
    } finally {
      setMerging(false);
    }
  };

  const confirm = (group: ItemSummary[], plan: MergePlan) =>
    Alert.alert(`Merge ${group.length} copies?`, mergeSummary(plan), [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Merge', style: 'destructive', onPress: () => void merge(group) },
    ]);

  return (
    <FlatList
      style={{ backgroundColor: theme.background }}
      data={groups ?? []}
      keyExtractor={(group) => group.map((row) => row.id).join('|')}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={styles.list}
      ListHeaderComponent={
        checking ? (
          <Notice icon="sync-outline" text="Checking for changes from your other devices…" />
        ) : stale ? (
          <Notice icon="cloud-offline-outline" text="Could not sync. Showing the copy on this device." />
        ) : null
      }
      ListEmptyComponent={
        groups === undefined ? (
          <Empty icon="hourglass-outline" title={error ? 'Could not look for duplicates' : 'Loading…'} hint={error?.message} />
        ) : (
          <Empty icon="checkmark-circle-outline" title="No duplicates" hint="Every article in your library has its own address." />
        )
      }
      renderItem={({ item: group }) => {
        const plan = planMerge(group);
        if (!plan) return null;
        return (
          <View style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
            <ThemedText type="smallBold" numberOfLines={3}>
              {group.length} copies of “{plan.keep.title}”
            </ThemedText>
            {[plan.keep, ...plan.drops].map((row) => (
              <Pressable
                key={row.id}
                accessibilityRole="button"
                accessibilityHint="Opens this copy"
                onPress={() => router.push({ pathname: '/article/[id]', params: { id: row.id } })}
                style={({ pressed }) => [styles.copy, { borderTopColor: theme.border }, pressed && { opacity: 0.6 }]}>
                <ThemedText type="small">
                  {savedOn(row)} · {plural(row.highlights.length, 'highlight')}
                  {row === plan.keep ? ' · stays' : ''}
                </ThemedText>
                {row.title !== plan.keep.title ? (
                  <ThemedText type="small" numberOfLines={2}>
                    {row.title}
                  </ThemedText>
                ) : null}
                <ThemedText type="caption" themeColor="textSecondary" numberOfLines={3}>
                  {row.url}
                </ThemedText>
              </Pressable>
            ))}
            <Button
              label={plan.drops.some((d) => d.savedAt < plan.keep.savedAt) ? 'Merge (keep the one with text)' : 'Merge (keep oldest)'}
              onPress={() => confirm(group, plan)}
              disabled={checking || merging}
            />
          </View>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  list: { padding: Spacing.three, gap: Spacing.three, flexGrow: 1 },
  card: { borderRadius: Radius.lg, borderCurve: 'continuous', padding: Spacing.three, gap: Spacing.two },
  copy: { minHeight: 44, justifyContent: 'center', paddingTop: Spacing.two, borderTopWidth: StyleSheet.hairlineWidth, gap: Spacing.half },
});
