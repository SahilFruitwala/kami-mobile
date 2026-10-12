import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, FlatList, Pressable, Share, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Chip, ChipRow, Empty, Field, IconButton, Screen, Sheet } from '@/components/ui';
import { HighlightSwatches, Spacing, type HighlightColor } from '@/constants/theme';
import { useAiStatus } from '@/hooks/use-ai';
import { useTheme } from '@/hooks/use-theme';
import { useDbQuery } from '@/hooks/use-library';
import { listAllHighlights, type VaultHighlight } from '@/lib/db/items';
import { removeHighlight, updateHighlight } from '@/lib/library-actions';

const INKS = Object.keys(HighlightSwatches) as HighlightColor[];
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

export default function VaultScreen() {
  const theme = useTheme();
  const { data, error } = useDbQuery(listAllHighlights, []);
  const ai = useAiStatus();
  const [ink, setInk] = useState<HighlightColor | null>(null);
  const [query, setQuery] = useState('');
  const [edit, setEdit] = useState<VaultHighlight | null>(null);
  const [note, setNote] = useState('');

  const q = query.trim().toLowerCase();
  const shown = (data ?? []).filter(
    (h) => (!ink || h.color === ink) && (!q || `${h.text} ${h.note} ${h.itemTitle}`.toLowerCase().includes(q)),
  );

  const exportAll = () =>
    Share.share({
      message: shown.map((h) => `> ${h.text}\n— ${h.itemTitle}${h.note ? `\nNote: ${h.note}` : ''}`).join('\n\n'),
    });

  return (
    <Screen title="Your vault" eyebrow="Highlight vault" icon="bookmark-outline" right={
        shown.length ? (
          <>
            {ai.enabled ? (
              <IconButton
                name="sparkles-outline"
                label="Themes and flashcards"
                onPress={() => router.push({ pathname: '/ai/vault', params: { ...(ink ? { ink } : {}), ...(q ? { q } : {}) } })}
              />
            ) : null}
            <IconButton name="share-outline" label="Export highlights" onPress={exportAll} />
          </>
        ) : null
      }>
      <View style={{ paddingHorizontal: Spacing.three }}>
        <Field placeholder="Search highlights" value={query} onChangeText={setQuery} clearButtonMode="while-editing" />
      </View>
      <ChipRow>
        {INKS.map((c) => (
          <Chip key={c} label={cap(c)} selected={ink === c} onPress={() => setInk(ink === c ? null : c)} />
        ))}
      </ChipRow>
      <FlatList
        data={shown}
        keyExtractor={(h) => `${h.itemId}:${h.id}`}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={shown.length ? { padding: Spacing.three, gap: Spacing.three } : { flex: 1 }}
        ListEmptyComponent={
          data === undefined ? (
            <Empty icon="hourglass-outline" title={error ? 'Could not load highlights' : 'Loading…'} hint={error?.message} />
          ) : (
            <Empty
              icon="bookmarks-outline"
              title={q || ink ? 'No matches' : 'No highlights yet'}
              hint={q || ink ? 'Try a different search or ink.' : 'Long-press a sentence while reading to keep it here.'}
            />
          )
        }
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole="button"
            accessibilityHint="Opens the article. Long press to edit."
            onPress={() => router.push({ pathname: '/article/[id]', params: { id: item.itemId } })}
            onLongPress={() => {
              setNote(item.note);
              setEdit(item);
            }}
            style={[styles.card, { backgroundColor: theme.backgroundElement, borderLeftColor: HighlightSwatches[item.color] }]}>
            <ThemedText type="serif" selectable style={styles.quote}>
              “{item.text}”
            </ThemedText>
            {item.note ? <ThemedText type="small">✎ {item.note}</ThemedText> : null}
            <ThemedText type="caption" themeColor="textSecondary" numberOfLines={1}>
              {item.itemTitle}
            </ThemedText>
          </Pressable>
        )}
      />
      <Sheet visible={!!edit} onClose={() => setEdit(null)} title="Edit highlight">
        <ChipRow>
          {INKS.map((c) => (
            <Chip key={c} label={cap(c)} selected={edit?.color === c} onPress={() => edit && setEdit({ ...edit, color: c })} />
          ))}
        </ChipRow>
        <Field placeholder="Note" value={note} onChangeText={setNote} multiline />
        <View style={{ gap: Spacing.two }}>
          <Button
            label="Save"
            onPress={() => {
              if (edit) void updateHighlight(edit.itemId, edit.id, { color: edit.color, note: note.trim() });
              setEdit(null);
            }}
          />
          <Button
            label="Delete highlight"
            kind="danger"
            onPress={() =>
              Alert.alert('Delete highlight?', undefined, [
                { text: 'Cancel', style: 'cancel' },
                {
                  text: 'Delete',
                  style: 'destructive',
                  onPress: () => {
                    if (edit) void removeHighlight(edit.itemId, edit.id);
                    setEdit(null);
                  },
                },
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
