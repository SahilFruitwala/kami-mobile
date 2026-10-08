import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, FlatList, Pressable, Share, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Empty, Field, IconButton, Screen, Sheet } from '@/components/ui';
import { HighlightColors, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useStore } from '@/lib/store';
import type { Highlight } from '@/lib/types';

export default function VaultScreen() {
  const theme = useTheme();
  const highlights = useStore((s) => s.highlights);
  const articles = useStore((s) => s.articles);
  const { patchHighlight, deleteHighlight } = useStore.getState();
  const [edit, setEdit] = useState<Highlight | null>(null);
  const [note, setNote] = useState('');

  const title = (id: string) => articles.find((a) => a.id === id)?.title ?? 'Deleted article';
  const sorted = useMemo(() => [...highlights].sort((a, b) => b.createdAt - a.createdAt), [highlights]);

  const exportAll = () =>
    Share.share({
      message: sorted
        .map((h) => `> ${h.text}\n— ${title(h.articleId)}${h.note ? `\nNote: ${h.note}` : ''}`)
        .join('\n\n'),
    });

  return (
    <Screen title="Vault" right={sorted.length ? <IconButton name="share-outline" label="Export highlights" onPress={exportAll} /> : null}>
      <FlatList
        data={sorted}
        keyExtractor={(h) => h.id}
        contentContainerStyle={sorted.length ? { padding: Spacing.three, gap: Spacing.three } : { flex: 1 }}
        ListEmptyComponent={<Empty icon="bookmarks-outline" title="No highlights yet" hint="Long-press a paragraph while reading to keep it here." />}
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push(`/article/${item.articleId}`)}
            onLongPress={() => {
              setNote(item.note ?? '');
              setEdit(item);
            }}
            style={[styles.card, { backgroundColor: theme.backgroundElement, borderLeftColor: HighlightColors[item.color].slice(0, 7) }]}>
            <ThemedText type="serif" style={styles.quote}>
              “{item.text}”
            </ThemedText>
            {item.note ? <ThemedText type="small">✎ {item.note}</ThemedText> : null}
            <ThemedText type="caption" themeColor="textSecondary">
              {title(item.articleId)}
            </ThemedText>
          </Pressable>
        )}
      />
      <Sheet visible={!!edit} onClose={() => setEdit(null)} title="Edit highlight">
        <Field placeholder="Note" value={note} onChangeText={setNote} multiline />
        <View style={{ gap: Spacing.two }}>
          <Button label="Save note" onPress={() => { if (edit) patchHighlight(edit.id, { note: note.trim() || undefined }); setEdit(null); }} />
          <Button
            label="Delete highlight"
            kind="danger"
            onPress={() =>
              Alert.alert('Delete highlight?', undefined, [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Delete', style: 'destructive', onPress: () => { if (edit) deleteHighlight(edit.id); setEdit(null); } },
              ])
            }
          />
        </View>
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { padding: Spacing.three, borderRadius: 12, borderLeftWidth: 4, gap: Spacing.two },
  quote: { fontWeight: '400', lineHeight: 26 },
});
