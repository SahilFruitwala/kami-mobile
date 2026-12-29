import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useNextInUpNext } from '@/hooks/use-collections';
import { useTheme } from '@/hooks/use-theme';

/** While reading something from Up Next: carry on with the article after it. */
export function NextInUpNext({ articleId, onOpen }: { articleId: string; onOpen: () => void }) {
  const theme = useTheme();
  const { data: next } = useNextInUpNext(articleId);
  if (!next) return null;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => {
        onOpen();
        router.replace({ pathname: '/article/[id]', params: { id: next.article.id } });
      }}
      style={({ pressed }) => [styles.row, { backgroundColor: pressed ? theme.backgroundSelected : theme.backgroundElement }]}>
      <View style={styles.text}>
        <ThemedText type="caption" themeColor="textSecondary" numberOfLines={1}>
          Next in {next.collection.name}
        </ThemedText>
        <ThemedText type="smallBold" numberOfLines={2}>
          {next.article.title}
        </ThemedText>
      </View>
      <Ionicons name="arrow-forward" size={18} color={theme.accent} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, padding: Spacing.three, borderRadius: Radius.lg, borderCurve: 'continuous' },
  text: { flex: 1, gap: Spacing.half },
});
