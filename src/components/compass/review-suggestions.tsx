import { router } from 'expo-router';
import { useRef } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { showToast } from '@/components/toast';
import { Spacing } from '@/constants/theme';
import { useReviewPack } from '@/hooks/use-compass';
import { describeError } from '@/lib/api/errors';
import { reviewGroups, type ReviewTarget } from '@/lib/compass-review-groups';
import type { CompassModel } from '@/lib/compass/model';
import { ensureArticle } from '@/lib/review-article';
import { SHELF_SEGMENTS } from '@/lib/shelves';

/**
 * Under the weekly review's questions: a few things that have been waiting, each opening where it
 * lives. Renders nothing when there is nothing to say; the habits show even if the server's part fails.
 */
export function ReviewSuggestions({ model, onOpenHabit }: { model: CompassModel; onOpenHabit: (id: string) => void }) {
  const { data, refetch } = useReviewPack();
  const opening = useRef(false);

  const openArticle = async (id: string) => {
    if (opening.current) return;
    opening.current = true;
    try {
      if (await ensureArticle(id)) router.push({ pathname: '/article/[id]', params: { id } });
      else {
        showToast('That article is no longer in your library.');
        void refetch();
      }
    } catch (err) {
      Alert.alert("Couldn't open that article", describeError(err));
    } finally {
      opening.current = false;
    }
  };

  const open = (t: ReviewTarget) => {
    if (t.kind === 'habit') onOpenHabit(t.id);
    else if (t.kind === 'article') void openArticle(t.id);
    else router.push({ pathname: '/shelves/[kind]/[id]', params: { kind: SHELF_SEGMENTS[t.kind], id: t.id } });
  };

  const groups = reviewGroups(model.toCheck, data, model.today);
  if (!groups.length) return null;
  return (
    <View style={styles.stack}>
      {groups.map((g) => (
        <View key={g.title}>
          <ThemedText type="caption" themeColor="textSecondary" accessibilityRole="header">
            {g.title}
          </ThemedText>
          {g.items.map((it) => (
            <Pressable
              key={it.target.id}
              accessibilityRole="button"
              accessibilityLabel={`${it.label}, ${it.note}`}
              onPress={() => open(it.target)}
              style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}>
              <ThemedText type="small" themeColor="accent" numberOfLines={2} style={styles.label}>
                {it.label}
              </ThemedText>
              <ThemedText type="caption" themeColor="textSecondary">
                {it.note}
              </ThemedText>
            </Pressable>
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: Spacing.three, paddingTop: Spacing.two },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.three, minHeight: 44 },
  label: { flex: 1 },
});
