import { router, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';

import { Cover } from '@/components/cover';
import { MediaShelf } from '@/components/shelf/media-shelf';
import { Segmented, VIEW_OPTIONS } from '@/components/shelf/segmented';
import { ThemedText } from '@/components/themed-text';
import { Chip, ChipRow, Empty, Field, IconButton, NeedsAccount, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useDebounced } from '@/hooks/use-debounced';
import { useShelfItemActions } from '@/hooks/use-shelf-item-actions';
import { useShelfCounts, useShelfItems } from '@/hooks/use-shelves';
import { useTheme } from '@/hooks/use-theme';
import type { ItemStatus, ShelfCard, ShelfTab } from '@/lib/api/types';
import { serverReady } from '@/lib/server-ready';
import { SHELF_SEGMENTS, SHELF_TABS, defaultStatus, hasDetail, statusFilters, statusText } from '@/lib/shelves';
import { describeError } from '@/lib/api/errors';
import { usePrefs } from '@/lib/prefs';

export default function ShelvesScreen() {
  if (!serverReady) {
    return (
      <Screen title="Shelves">
        <NeedsAccount what="Shelves" />
      </Screen>
    );
  }
  return <Shelves />;
}

function Shelves() {
  const layout = usePrefs((s) => s.prefs.shelvesView);
  const setPrefs = usePrefs((s) => s.setPrefs);
  const [tab, setTab] = useState<ShelfTab>('movie');
  // The shelf shows everything together; the list opens on what's next / underway.
  const opening = (t: ShelfTab) => (layout === 'shelf' ? null : defaultStatus(t));
  const [status, setStatus] = useState<ItemStatus | null>(opening('movie'));
  const [query, setQuery] = useState('');
  const q = useDebounced(query.trim());

  const media = tab === 'wishlist' ? null : tab;
  const shelf = layout === 'shelf' && media !== null;
  const counts = useShelfCounts();
  const list = useShelfItems(tab, status, q);
  const items = list.data?.pages.flat() ?? [];
  const label = SHELF_TABS.find((t) => t.tab === tab)!.label;

  const switchTab = (t: ShelfTab) => {
    setTab(t);
    setStatus(opening(t));
  };

  const refresh = () => {
    void counts.refetch();
    void list.refetch();
  };

  const more = () => list.hasNextPage && !list.isFetchingNextPage && void list.fetchNextPage();
  // Shelf rows scroll sideways, so there is no "end of list" to page on: bring in the whole collection.
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = list;
  useEffect(() => {
    if (shelf && hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [shelf, hasNextPage, isFetchingNextPage, fetchNextPage]);
  const refreshControl = <RefreshControl refreshing={list.isRefetching && !list.isFetchingNextPage} onRefresh={refresh} />;
  const emptyState = list.isPending ? (
      <Empty icon="hourglass-outline" title="Loading…" />
    ) : list.error ? (
      <Empty icon="cloud-offline-outline" title="Could not load this shelf" hint={describeError(list.error)} />
    ) : (
      <Empty
        icon="albums-outline"
        title={q || status ? 'No matches' : 'Empty shelf'}
        hint={q || status ? 'Try a different search or filter.' : 'Tap + to look something up and add it.'}
      />
    );

  return (
    <Screen
      title="Shelves"
      right={
        <IconButton
          name="add-circle-outline"
          label={`Add to ${label}`}
          onPress={() => router.push({ pathname: '/shelves/add', params: { tab } })}
        />
      }>
      <ChipRow>
        {SHELF_TABS.map((t) => {
          const n = counts.data?.[t.tab];
          return <Chip key={t.tab} label={n == null ? t.label : `${t.label} · ${n}`} selected={tab === t.tab} onPress={() => switchTab(t.tab)} />;
        })}
      </ChipRow>
      <View style={[styles.search, styles.controls]}>
        {media ? <Segmented options={VIEW_OPTIONS} value={layout} onChange={(v) => {
            setPrefs({ shelvesView: v });
            setStatus(v === 'shelf' ? null : defaultStatus(tab));
          }} /> : null}
        <Field placeholder={`Search ${label.toLowerCase()}`} value={query} onChangeText={setQuery} clearButtonMode="while-editing" returnKeyType="search" />
      </View>
      <ChipRow>
        <Chip label="All" selected={status === null} onPress={() => setStatus(null)} />
        {statusFilters(tab).map((s) => (
          <Chip key={s} label={statusText(tab, s)} selected={status === s} onPress={() => setStatus(status === s ? null : s)} />
        ))}
      </ChipRow>
      {shelf && media ? (
        <MediaShelf
          tab={media}
          items={items}
          animKey={`${tab}|${status}|${q}`}
          empty={emptyState}
          refreshControl={refreshControl}
        />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(i) => i.id}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={items.length ? undefined : styles.grow}
          refreshControl={refreshControl}
          onEndReachedThreshold={0.5}
          onEndReached={more}
          ListEmptyComponent={emptyState}
          renderItem={({ item }) => <Row tab={tab} item={item} />}
        />
      )}
    </Screen>
  );
}

function Row({ tab, item }: { tab: ShelfTab; item: ShelfCard }) {
  const theme = useTheme();
  const { setDone, remove, busy } = useShelfItemActions(tab, item);
  const detail = hasDetail(tab);
  const done = item.status === 'done';
  const sub = item.subtitle ?? (item.year ? String(item.year) : null);

  const pct =
    tab === 'tv' && item.totalEpisodes
      ? ((item.episodesWatched ?? 0) / item.totalEpisodes) * 100
      : tab === 'book' && item.progressPercent
        ? item.progressPercent
        : null;
  const progress =
    tab === 'tv' && (item.episodesWatched || item.totalEpisodes)
      ? `${item.episodesWatched ?? 0}${item.totalEpisodes ? ` / ${item.totalEpisodes}` : ''} ep${item.lastEpisode ? ` · ${item.lastEpisode}` : ''}`
      : tab === 'book' && item.progressPercent
        ? `${item.progressPercent}% read`
        : null;

  return (
    <View style={[styles.row, { borderBottomColor: theme.border }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityHint={detail ? 'Opens details. Long press to remove.' : 'Long press to remove'}
        onPress={detail ? () => router.push(`/shelves/${SHELF_SEGMENTS[tab]}/${item.id}` as Href) : undefined}
        onLongPress={() => remove()}
        style={({ pressed }) => [styles.main, { opacity: pressed && detail ? 0.6 : 1 }]}>
        <Cover item={item} width={44} dimmed={item.status === 'abandoned'} />
        <View style={styles.text}>
          <ThemedText type="serif" numberOfLines={2}>
            {item.title}
          </ThemedText>
          {sub ? (
            <ThemedText type="caption" themeColor="textSecondary" numberOfLines={1}>
              {sub}
            </ThemedText>
          ) : null}
          {pct != null ? (
            <View style={[styles.track, { backgroundColor: theme.backgroundSelected }]}>
              <View style={{ height: 3, width: `${Math.min(100, pct)}%`, backgroundColor: done ? theme.accent : '#7C9A6B' }} />
            </View>
          ) : null}
          {progress ? (
            <ThemedText type="caption" themeColor="textSecondary">
              {progress}
            </ThemedText>
          ) : null}
        </View>
      </Pressable>
      <Chip label={statusText(tab, item.status)} selected={done} onPress={busy ? undefined : () => setDone(!done)} />
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flexGrow: 1 },
  search: { paddingHorizontal: Spacing.three },
  controls: { gap: Spacing.two },
  text: { flex: 1, gap: Spacing.one },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.three,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  track: { height: 3, borderRadius: 2, overflow: 'hidden', marginTop: Spacing.one },
});
