import * as WebBrowser from 'expo-web-browser';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Chip, ChipRow, Empty, Field, IconButton, Screen, Sheet, timeAgo } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useStore } from '@/lib/store';

type Mode = 'unread' | 'all' | 'saved';

export default function FeedsScreen() {
  const theme = useTheme();
  const feeds = useStore((s) => s.feeds);
  const entries = useStore((s) => s.entries);
  const { addFeed, markEntry, markAllRead, saveEntry } = useStore.getState();
  const [mode, setMode] = useState<Mode>('unread');
  const [feedId, setFeedId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [url, setUrl] = useState('');

  const data = useMemo(
    () =>
      entries
        .filter((e) => (!feedId || e.feedId === feedId) && (mode === 'all' || (mode === 'unread' ? !e.read : e.saved)))
        .sort((a, b) => b.publishedAt - a.publishedAt),
    [entries, mode, feedId],
  );
  const feedName = (id: string) => feeds.find((f) => f.id === id)?.title ?? '';

  return (
    <Screen
      title="Feeds"
      right={
        <>
          <IconButton name="checkmark-done-outline" label="Mark all read" onPress={markAllRead} />
          <IconButton name="add-circle-outline" label="Add feed" onPress={() => setAdding(true)} />
        </>
      }>
      <ChipRow>
        {(['unread', 'all', 'saved'] as Mode[]).map((m) => (
          <Chip key={m} label={m[0].toUpperCase() + m.slice(1)} selected={mode === m} onPress={() => setMode(m)} />
        ))}
      </ChipRow>
      <ChipRow>
        <Chip label="All feeds" selected={!feedId} onPress={() => setFeedId(null)} />
        {feeds.map((f) => (
          <Chip key={f.id} label={f.title} selected={feedId === f.id} onPress={() => setFeedId(feedId === f.id ? null : f.id)} />
        ))}
      </ChipRow>
      <FlatList
        data={data}
        keyExtractor={(e) => e.id}
        contentContainerStyle={data.length ? undefined : { flex: 1 }}
        ListEmptyComponent={<Empty icon="newspaper-outline" title="All caught up" hint="New entries appear here after a refresh." />}
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              markEntry(item.id, true);
              WebBrowser.openBrowserAsync(item.url);
            }}
            style={[styles.row, { borderBottomColor: theme.border, opacity: item.read ? 0.6 : 1 }]}>
            <View style={styles.flex}>
              <ThemedText type="caption" themeColor="textSecondary">
                {feedName(item.feedId)} · {timeAgo(item.publishedAt)}
              </ThemedText>
              <ThemedText type="serif">{item.title}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary" numberOfLines={2}>
                {item.summary}
              </ThemedText>
            </View>
            <View>
              <IconButton name={item.saved ? 'bookmark' : 'bookmark-outline'} label="Save to library" active={item.saved} onPress={() => !item.saved && saveEntry(item.id)} />
              <IconButton name={item.read ? 'mail-open-outline' : 'mail-unread-outline'} label={item.read ? 'Mark unread' : 'Mark read'} onPress={() => markEntry(item.id, !item.read)} />
            </View>
          </Pressable>
        )}
      />
      <Sheet visible={adding} onClose={() => setAdding(false)} title="Add feed">
        <Field placeholder="Feed or site URL" keyboardType="url" value={url} onChangeText={setUrl} />
        <Button
          label="Add"
          disabled={!url.trim()}
          onPress={() => {
            addFeed(url);
            setUrl('');
            setAdding(false);
          }}
        />
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: Spacing.one },
  row: { flexDirection: 'row', gap: Spacing.three, padding: Spacing.three, borderBottomWidth: StyleSheet.hairlineWidth },
});
