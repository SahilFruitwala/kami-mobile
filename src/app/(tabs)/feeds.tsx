import * as Clipboard from 'expo-clipboard';
import * as WebBrowser from 'expo-web-browser';
import { memo, useCallback, useMemo, useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Chip, ChipRow, Empty, Field, IconButton, NeedsAccount, Notice, Screen, Sheet, timeAgo } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useFeedActions, useFeedEntries, useFeedsOverview } from '@/hooks/use-feeds';
import { useTheme } from '@/hooks/use-theme';
import { isApiError } from '@/lib/api/client';
import type { FeedEntry, FeedEntryView } from '@/lib/api/feeds';
import { serverReady } from '@/lib/server-ready';

const VIEWS: FeedEntryView[] = ['unread', 'all', 'saved'];
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

const errorText = (e: unknown) =>
  isApiError(e, 429) ? `Too many requests. Try again in ${Math.ceil((e.retryAfter ?? 60) / 60)} min.` : e instanceof Error ? e.message : 'Something went wrong.';

export default function FeedsScreen() {
  if (!serverReady) {
    return (
      <Screen title="Feeds">
        <NeedsAccount what="Feeds and newsletters" />
      </Screen>
    );
  }
  return <FeedsList />;
}

function FeedsList() {
  const [view, setView] = useState<FeedEntryView>('unread');
  const [feedId, setFeedId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [managing, setManaging] = useState(false);

  const overview = useFeedsOverview();
  const entries = useFeedEntries(view, feedId);
  const actions = useFeedActions();

  const feeds = overview.data?.feeds ?? [];
  const data = useMemo(() => entries.data?.pages.flatMap((p) => p.entries) ?? [], [entries.data]);

  const open = useCallback(
    (e: FeedEntry) => {
      if (e.state === null) actions.markRead.mutate([e.id]);
      void WebBrowser.openBrowserAsync(e.url);
    },
    [actions.markRead],
  );
  const save = useCallback(
    (e: FeedEntry) => {
      if (e.state === 'saved') return;
      actions.save.mutate(e.id, { onError: (err) => Alert.alert('Could not save', errorText(err)) });
    },
    [actions.save],
  );
  const toggleRead = useCallback((e: FeedEntry) => e.state === null && actions.markRead.mutate([e.id]), [actions.markRead]);

  const refreshing = actions.refresh.isPending;
  const refresh = () => actions.refresh.mutate({ feedId: feedId ?? undefined }, { onError: (err) => Alert.alert('Refresh failed', errorText(err)) });

  return (
    <Screen
      title="Feeds"
      right={
        <>
          <IconButton name="checkmark-done-outline" label="Mark all read" onPress={() => actions.markAllRead.mutate(feedId)} />
          <IconButton name="options-outline" label="Manage feeds" onPress={() => setManaging(true)} />
          <IconButton name="add-circle-outline" label="Add feed" onPress={() => setAdding(true)} />
        </>
      }>
      <ChipRow>
        {VIEWS.map((m) => (
          <Chip key={m} label={cap(m)} selected={view === m} onPress={() => setView(m)} />
        ))}
      </ChipRow>
      <ChipRow>
        <Chip label="All feeds" selected={!feedId} onPress={() => setFeedId(null)} />
        {feeds.map((f) => (
          <Chip key={f.id} label={f.unread ? `${f.title} · ${f.unread}` : f.title} selected={feedId === f.id} onPress={() => setFeedId(feedId === f.id ? null : f.id)} />
        ))}
      </ChipRow>
      {entries.isError && data.length ? (
        <View style={styles.notice}>
          <Notice icon="alert-circle-outline" text="Could not refresh. Showing saved entries." />
        </View>
      ) : null}
      <FlatList
        data={data}
        keyExtractor={(e) => e.id}
        contentInsetAdjustmentBehavior="automatic"
        refreshing={refreshing}
        onRefresh={refresh}
        onEndReached={() => entries.hasNextPage && !entries.isFetchingNextPage && void entries.fetchNextPage()}
        onEndReachedThreshold={0.6}
        contentContainerStyle={data.length ? undefined : { flex: 1 }}
        ListEmptyComponent={
          entries.isPending ? (
            <Empty icon="hourglass-outline" title="Loading…" />
          ) : entries.isError ? (
            <Empty icon="alert-circle-outline" title="Could not load entries" hint={errorText(entries.error)} />
          ) : !feeds.length ? (
            <Empty icon="newspaper-outline" title="No feeds yet" hint="Tap + to follow a site, blog or newsletter." />
          ) : (
            <Empty icon="newspaper-outline" title={view === 'unread' ? 'All caught up' : 'Nothing here'} hint="Pull down to check your feeds for new entries." />
          )
        }
        ListFooterComponent={entries.isFetchingNextPage ? <Notice icon="hourglass-outline" text="Loading more…" /> : null}
        renderItem={({ item }) => <EntryRow entry={item} onOpen={open} onSave={save} onRead={toggleRead} />}
      />

      <AddFeedSheet visible={adding} onClose={() => setAdding(false)} />
      <ManageSheet visible={managing} onClose={() => setManaging(false)} />
    </Screen>
  );
}

const EntryRow = memo(function EntryRow({
  entry,
  onOpen,
  onSave,
  onRead,
}: {
  entry: FeedEntry;
  onOpen: (e: FeedEntry) => void;
  onSave: (e: FeedEntry) => void;
  onRead: (e: FeedEntry) => void;
}) {
  const theme = useTheme();
  const read = entry.state !== null;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => onOpen(entry)}
      style={[styles.row, { borderBottomColor: theme.border, opacity: read ? 0.6 : 1 }]}>
      <View style={styles.flex}>
        <ThemedText type="caption" themeColor="textSecondary">
          {entry.feedTitle} · {timeAgo(entry.publishedAt)}
        </ThemedText>
        <ThemedText type="serif">{entry.title}</ThemedText>
        {entry.excerpt ? (
          <ThemedText type="small" themeColor="textSecondary" numberOfLines={2}>
            {entry.excerpt}
          </ThemedText>
        ) : null}
      </View>
      <View>
        <IconButton name={entry.state === 'saved' ? 'bookmark' : 'bookmark-outline'} label="Save to library" active={entry.state === 'saved'} onPress={() => onSave(entry)} />
        <IconButton name={read ? 'mail-open-outline' : 'mail-unread-outline'} label={read ? 'Read' : 'Mark read'} onPress={() => onRead(entry)} />
      </View>
    </Pressable>
  );
});

function AddFeedSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { add } = useFeedActions();
  const [url, setUrl] = useState('');
  const submit = () => {
    if (!url.trim() || add.isPending) return;
    add.mutate(url.trim(), {
      onSuccess: () => {
        setUrl('');
        onClose();
      },
    });
  };
  return (
    <Sheet visible={visible} onClose={onClose} title="Add feed">
      <Field
        placeholder="Feed or site URL"
        keyboardType="url"
        autoCapitalize="none"
        autoCorrect={false}
        value={url}
        onChangeText={(t) => {
          setUrl(t);
          add.reset();
        }}
        onSubmitEditing={submit}
      />
      {add.isError ? (
        <ThemedText type="small" selectable style={{ color: '#C0392B' }}>
          {errorText(add.error)}
        </ThemedText>
      ) : null}
      <Button label={add.isPending ? 'Finding feed…' : 'Add'} disabled={!url.trim() || add.isPending} onPress={submit} />
    </Sheet>
  );
}

function ManageSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const overview = useFeedsOverview();
  const { remove, inbox } = useFeedActions();
  const feeds = overview.data?.feeds ?? [];
  const mailbox = overview.data?.inbox;

  const confirmRemove = (id: string, title: string) =>
    Alert.alert(`Unfollow “${title}”?`, 'Entries you saved to your library stay there.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Unfollow', style: 'destructive', onPress: () => remove.mutate(id) },
    ]);

  return (
    <Sheet visible={visible} onClose={onClose} title="Manage feeds">
      {feeds.length === 0 ? <ThemedText themeColor="textSecondary">You are not following anything yet.</ThemedText> : null}
      {feeds.map((f) => (
        <View key={f.id} style={styles.manageRow}>
          <View style={styles.flex}>
            <ThemedText numberOfLines={1}>{f.title}</ThemedText>
            <ThemedText type="caption" themeColor="textSecondary" numberOfLines={1}>
              {f.kind === 'email' ? 'Newsletter' : (f.siteUrl ?? f.url ?? '')}
              {f.lastError ? ` · ${f.lastError}` : ''}
            </ThemedText>
          </View>
          <IconButton name="trash-outline" label={`Unfollow ${f.title}`} onPress={() => confirmRemove(f.id, f.title)} />
        </View>
      ))}
      {mailbox?.enabled ? (
        <View style={{ gap: Spacing.two }}>
          <ThemedText type="caption" themeColor="textSecondary">
            NEWSLETTER ADDRESS
          </ThemedText>
          {mailbox.address ? (
            <>
              <ThemedText selectable>{mailbox.address}</ThemedText>
              <View style={styles.buttons}>
                <Button label="Copy" kind="plain" onPress={() => void Clipboard.setStringAsync(mailbox.address!)} />
                <Button
                  label="New address"
                  kind="plain"
                  onPress={() =>
                    Alert.alert('Get a new address?', 'Mail sent to the old address will be dropped.', [
                      { text: 'Cancel', style: 'cancel' },
                      { text: 'Replace', style: 'destructive', onPress: () => inbox.mutate(true) },
                    ])
                  }
                />
              </View>
            </>
          ) : (
            <Button label="Create address" onPress={() => inbox.mutate(false)} disabled={inbox.isPending} />
          )}
        </View>
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: Spacing.one },
  row: { flexDirection: 'row', gap: Spacing.three, padding: Spacing.three, borderBottomWidth: StyleSheet.hairlineWidth },
  notice: { paddingHorizontal: Spacing.three, paddingBottom: Spacing.one },
  manageRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  buttons: { flexDirection: 'row', gap: Spacing.two },
});
