import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, View } from 'react-native';

import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { ItemSummary } from '@/lib/db/items';
import { domainOf, minutesLabel } from '@/lib/gloss/format';
import { topicFamily, topicLabel, topicOf } from '@/lib/gloss/palette';
import { ThemedText } from './themed-text';
import { timeAgo } from './ui';

/** Gold star for favorites (web `#c99a2e`). */
export const FAVORITE = '#C99A2E';

export function ArticleRow({
  article,
  progress = 0,
  selected,
  selecting,
  onPress,
  onLongPress,
}: {
  article: ItemSummary;
  /** Reading position 0..1, if any. */
  progress?: number;
  selected: boolean;
  selecting: boolean;
  onPress: () => void;
  onLongPress: () => void;
}) {
  const theme = useTheme();
  const topic = topicOf(article);
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      onLongPress={onLongPress}
      style={[
        styles.row,
        { borderBottomColor: theme.border, backgroundColor: selected ? theme.backgroundSelected : 'transparent' },
      ]}>
      <View style={[styles.spine, { backgroundColor: topicFamily(topic).mid }]} />
      {selecting ? (
        <Ionicons
          name={selected ? 'checkmark-circle' : 'ellipse-outline'}
          size={22}
          color={selected ? theme.accent : theme.textSecondary}
        />
      ) : null}
      <View style={styles.body}>
        <ThemedText type="serif" numberOfLines={2}>
          {article.title}
        </ThemedText>
        <ThemedText type="caption" themeColor="textSecondary" numberOfLines={1}>
          {article.siteName || domainOf(article.url)} · {minutesLabel(article.readingMinutes)} · {timeAgo(article.savedAt)}
          {article.pending ? ' · queued' : ''}
        </ThemedText>
        {article.tags.length ? (
          <ThemedText type="caption" numberOfLines={1} style={{ color: topicFamily(topic).mid }}>
            {article.tags.map((t) => topicLabel(t.toLowerCase(), article.tags)).join('  ·  ')}
          </ThemedText>
        ) : null}
        {progress > 0 && progress < 1 ? (
          <View style={[styles.track, { backgroundColor: theme.backgroundSelected }]}>
            <View style={[styles.fill, { backgroundColor: theme.text, width: `${progress * 100}%` }]} />
          </View>
        ) : null}
      </View>
      {article.favorited ? <Ionicons name="star" size={15} color={FAVORITE} accessibilityLabel="Favorite" /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingLeft: Spacing.three,
    paddingRight: Spacing.three,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  spine: { width: 4, alignSelf: 'stretch', borderRadius: 2, marginRight: -Spacing.one },
  body: { flex: 1, gap: Spacing.one },
  track: { height: 3, borderRadius: 2, marginTop: Spacing.one, overflow: 'hidden' },
  fill: { height: 3 },
});
