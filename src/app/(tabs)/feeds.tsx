import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { memo, useCallback, useMemo, useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Chip, ChipRow, Empty, Field, IconButton, NeedsAccount, Notice, Screen, Segmented, Sheet, timeAgo } from '@/components/ui';
import { Spacing, Type } from '@/constants/theme';
import { aiKeys, useAiStatus } from '@/hooks/use-ai';
import { useFeedActions, useFeedEntries, useFeedsOverview } from '@/hooks/use-feeds';
import { useTheme } from '@/hooks/use-theme';
import { aiApi } from '@/lib/api/ai';
import { describeError } from '@/lib/api/errors';
import type { FeedEntry, FeedEntryView } from '@/lib/api/feeds';
import { serverReady } from '@/lib/server-ready';

const VIEWS: FeedEntryView[] = ['unread', 'all', 'saved'];
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

const errorText = (e: unknown) => describeError(e, 'Something went wrong.');

export default function FeedsScreen() {
  if (!serverReady) {
    return (
      <Screen title="Your feeds" eyebrow="Feeds & newsletters" icon="logo-rss">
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

  const ai = useAiStatus();
  const [summaryOf, setSummaryOf] = useState<FeedEntry | null>(null);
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
      title="Your feeds"
      eyebrow="Feeds & newsletters"
      icon="logo-rss"
      right={
        <>
          {ai.enabled ? (
            <IconButton name="sparkles-outline" label="Digest unread" onPress={() => router.push({ pathname: '/ai/digest', params: feedId ? { feedId } : {} })} />
          ) : null}
          <IconButton name="checkmark-done-outline" label="Mark all read" onPress={() => actions.markAllRead.mutate(feedId)} />
          <IconButton name="options-outline" label="Manage feeds" onPress={() => router.push('/feeds/manage')} />
          <IconButton name="add-circle-outline" label="Add feed" onPress={() => setAdding(true)} />
        </>
      }>
      <View style={styles.seg}>
        <Segmented<FeedEntryView> label="Entries" stretch value={view} onChange={setView} options={VIEWS.map((m) => ({ id: m, label: cap(m) }))} />
      </View>
      <ChipRow>
        <Chip label="All feeds" selected={!feedId} onPress={() => setFeedId(null)} />
        {feeds.map((f) => (
          <Chip key={f.id} label={f.title} count={f.unread || undefined} selected={feedId === f.id} onPress={() => setFeedId(feedId === f.id ? null : f.id)} />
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
        renderItem={({ item }) => <EntryRow entry={item} onOpen={open} onSave={save} onRead={toggleRead} onSummary={ai.enabled ? setSummaryOf : undefined} />}
      />

      <AddFeedSheet visible={adding} onClose={() => setAdding(false)} />
      <EntrySummarySheet entry={summaryOf} onClose={() => setSummaryOf(null)} onOpen={open} onSave={save} />
    </Screen>
  );
}

const EntryRow = memo(function EntryRow({
  entry,
  onOpen,
  onSave,
  onRead,
  onSummary,
}: {
  entry: FeedEntry;
  onOpen: (e: FeedEntry) => void;
  onSave: (e: FeedEntry) => void;
  onRead: (e: FeedEntry) => void;
  /** Long press: a short AI summary (when AI is set up). */
  onSummary?: (e: FeedEntry) => void;
}) {
  const theme = useTheme();
  const read = entry.state !== null;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => onOpen(entry)}
      onLongPress={onSummary ? () => onSummary(entry) : undefined}
      accessibilityHint={onSummary ? 'Long press for a short summary' : undefined}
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

/** A short summary of one entry, made (and cached on the server) the first time it's asked for (web `EntrySummary`). */
function EntrySummarySheet({ entry, onClose, onOpen, onSave }: { entry: FeedEntry | null; onClose: () => void; onOpen: (e: FeedEntry) => void; onSave: (e: FeedEntry) => void }) {
  const query = useQuery({
    queryKey: aiKeys.entrySummary(entry?.id ?? ''),
    queryFn: () => aiApi.entrySummary(entry!.id),
    enabled: !!entry,
    staleTime: Infinity,
    retry: false,
  });
  return (
    <Sheet visible={!!entry} onClose={onClose} title="Summary">
      {entry ? (
        <>
          <ThemedText type="serif">{entry.title}</ThemedText>
          {query.isPending ? (
            <ThemedText type="small" themeColor="textSecondary">
              Summarizing…
            </ThemedText>
          ) : query.isError ? (
            <ThemedText type="small" themeColor="danger">
              {describeError(query.error, 'Could not summarize this entry.')}
            </ThemedText>
          ) : query.data ? (
            <View style={styles.summary}>
              <ThemedText type="serif" themeColor="textSoft" style={styles.summaryText}>
                {query.data.tldr}
              </ThemedText>
              {query.data.keyPoints.map((p, i) => (
                <ThemedText key={i} type="small" themeColor="textSoft">
                  · {p}
                </ThemedText>
              ))}
            </View>
          ) : null}
          <View style={styles.summaryActions}>
            <Button label="Open" kind="plain" icon="open-outline" onPress={() => (onClose(), onOpen(entry))} style={styles.flex} />
            <Button label={entry.state === 'saved' ? 'Saved' : 'Save'} icon="bookmark-outline" disabled={entry.state === 'saved'} onPress={() => (onClose(), onSave(entry))} style={styles.flex} />
          </View>
        </>
      ) : null}
    </Sheet>
  );
}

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
        <ThemedText type="small" selectable themeColor="danger">
          {errorText(add.error)}
        </ThemedText>
      ) : null}
      <Button label={add.isPending ? 'Finding feed…' : 'Add'} disabled={!url.trim() || add.isPending} onPress={submit} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  summary: { gap: Spacing.two },
  summaryText: { fontFamily: Type.display },
  summaryActions: { flexDirection: 'row', gap: Spacing.two },
  seg: { paddingHorizontal: Spacing.three, paddingTop: Spacing.two },
  flex: { flex: 1, gap: Spacing.one },
  row: { flexDirection: 'row', gap: Spacing.three, padding: Spacing.three, borderBottomWidth: StyleSheet.hairlineWidth },
  notice: { paddingHorizontal: Spacing.three, paddingBottom: Spacing.one },
});
