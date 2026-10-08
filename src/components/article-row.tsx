import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, View } from 'react-native';

import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { Article } from '@/lib/types';
import { ThemedText } from './themed-text';
import { timeAgo } from './ui';

export function readMinutes(a: Article) {
  const words = a.blocks.join(' ').split(/\s+/).length;
  return Math.max(1, Math.round(words / 220));
}

export function ArticleRow({
  article,
  selected,
  selecting,
  onPress,
  onLongPress,
}: {
  article: Article;
  selected: boolean;
  selecting: boolean;
  onPress: () => void;
  onLongPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      onLongPress={onLongPress}
      style={[
        styles.row,
        { borderBottomColor: theme.border, backgroundColor: selected ? theme.backgroundSelected : 'transparent' },
      ]}>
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
          {article.site} · {readMinutes(article)} min · {timeAgo(article.savedAt)}
          {article.pending ? ' · queued' : ''}
          {article.tags.length ? ` · ${article.tags.map((t) => `#${t}`).join(' ')}` : ''}
        </ThemedText>
        {article.progress > 0 && article.progress < 1 ? (
          <View style={[styles.track, { backgroundColor: theme.backgroundSelected }]}>
            <View style={[styles.fill, { backgroundColor: theme.accent, width: `${article.progress * 100}%` }]} />
          </View>
        ) : null}
      </View>
      {article.favorite ? <Ionicons name="heart" size={16} color={theme.accent} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.three,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  body: { flex: 1, gap: Spacing.one },
  track: { height: 3, borderRadius: 2, marginTop: Spacing.one, overflow: 'hidden' },
  fill: { height: 3 },
});
