import { router, type Href } from 'expo-router';
import { memo, useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';

import { Cover } from '@/components/cover';
import { RequireServer } from '@/components/require-server';
import { ThemedText } from '@/components/themed-text';
import { Chip, ChipRow, Empty, Field, IconButton, ProgressBar, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useDebounced } from '@/hooks/use-debounced';
import { useShelfItemActions } from '@/hooks/use-shelf-item-actions';
import { WatchFilterSheet } from '@/components/shelves/watch-filter';
import { useShelfCounts, useShelfItems, useWatchProvidersBatch } from '@/hooks/use-shelves';
import { useTheme } from '@/hooks/use-theme';
import { describeError } from '@/lib/api/errors';
import type { ItemStatus, ShelfCard, ShelfTab } from '@/lib/api/types';
import { storage } from '@/lib/storage';
import { filterByService, guessCountry, regionName } from '@/lib/watch';
import { SHELF_SEGMENTS, SHELF_TABS, defaultStatus, hasDetail, statusFilters, statusText } from '@/lib/shelves';

export default function ShelvesScreen() {
  return (
    <RequireServer what="Shelves" title="Shelves">
      <Shelves />
    </RequireServer>
  );
}

function Shelves() {
  const [tab, setTab] = useState<ShelfTab>('movie');
  const [status, setStatus] = useState<ItemStatus | null>(defaultStatus('movie'));
  const [query, setQuery] = useState('');
  const q = useDebounced(query.trim());

  const counts = useShelfCounts();
  const list = useShelfItems(tab, status, q);
  const actions = useShelfItemActions(tab);
  const pages = list.data?.pages;
  const all = useMemo(() => pages?.flat() ?? [], [pages]);

  // "Where to watch" is per device: one country, and one service per movie/tv shelf.
  const watchable = tab === 'movie' || tab === 'tv';
  const [country, setCountryState] = useState(() => storage.getItem('kami-watch-country') ?? guessCountry());
  const [services, setServices] = useState<Record<string, string | null>>(() => ({
    movie: storage.getItem('kami-movie-watch-service'),
    tv: storage.getItem('kami-tv-watch-service'),
  }));
  const service = watchable ? (services[tab] ?? null) : null;
  const [watchOpen, setWatchOpen] = useState(false);
  const tmdbIds = useMemo(() => [...new Set(all.flatMap((i) => (i.tmdbId != null ? [String(i.tmdbId)] : [])))].sort(), [all]);
  const providers = useWatchProvidersBatch(tab === 'tv' ? 'tv' : 'movie', tmdbIds, watchable && (watchOpen || service != null));
  const items = useMemo(() => (service && providers.data ? filterByService(all, providers.data, country, service) : all), [all, service, providers.data, country]);
  const setCountry = (code: string) => {
    setCountryState(code);
    storage.setItem('kami-watch-country', code);
  };
  const setService = (name: string | null) => {
    setServices((cur) => ({ ...cur, [tab]: name }));
    if (name) storage.setItem(`kami-${tab}-watch-service`, name);
    else storage.removeItem(`kami-${tab}-watch-service`);
  };
  const label = SHELF_TABS.find((t) => t.tab === tab)!.label;

  const switchTab = (t: ShelfTab) => {
    setTab(t);
    setStatus(defaultStatus(t));
  };

  const refresh = () => {
    void counts.refetch();
    void list.refetch();
  };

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
      <View style={styles.search}>
        <Field placeholder={`Search ${label.toLowerCase()}`} value={query} onChangeText={setQuery} clearButtonMode="while-editing" returnKeyType="search" />
      </View>
      <ChipRow>
        <Chip label="All" selected={status === null} onPress={() => setStatus(null)} />
        {statusFilters(tab).map((s) => (
          <Chip key={s} label={statusText(tab, s)} selected={status === s} onPress={() => setStatus(status === s ? null : s)} />
        ))}
        {watchable ? <Chip label={service ? `${service} · ${regionName(country)}` : 'Where to watch'} selected={service != null} onPress={() => setWatchOpen(true)} /> : null}
      </ChipRow>
      <FlatList
        data={items}
        keyExtractor={(i) => i.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={items.length ? undefined : styles.grow}
        refreshControl={<RefreshControl refreshing={list.isRefetching && !list.isFetchingNextPage} onRefresh={refresh} />}
        onEndReachedThreshold={0.5}
        onEndReached={() => list.hasNextPage && !list.isFetchingNextPage && void list.fetchNextPage()}
        ListEmptyComponent={
          list.isPending ? (
            <Empty icon="hourglass-outline" title="Loading…" />
          ) : list.error ? (
            <Empty icon="cloud-offline-outline" title="Could not load this shelf" hint={describeError(list.error)} />
          ) : (
            <Empty
              icon="albums-outline"
              title={q || status ? 'No matches' : 'Empty shelf'}
              hint={q || status ? 'Try a different search or filter.' : 'Tap + to look something up and add it.'}
            />
          )
        }
        renderItem={({ item }) => (
          <Row tab={tab} item={item} busy={actions.isBusy(item.id)} onSetDone={actions.setDone} onRemove={actions.remove} />
        )}
      />
      <WatchFilterSheet
        visible={watchOpen}
        onClose={() => setWatchOpen(false)}
        providers={providers.data}
        loading={providers.isFetching}
        country={country}
        service={service}
        onCountry={setCountry}
        onService={setService}
      />
    </Screen>
  );
}

type RowProps = {
  tab: ShelfTab;
  item: ShelfCard;
  busy: boolean;
  onSetDone: (item: ShelfCard, done: boolean) => void;
  onRemove: (item: ShelfCard) => void;
};

const Row = memo(function Row({ tab, item, busy, onSetDone, onRemove }: RowProps) {
  const theme = useTheme();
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
        onLongPress={() => onRemove(item)}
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
            <View style={styles.track}>
              <ProgressBar value={pct / 100} color={done ? theme.accent : theme.success} />
            </View>
          ) : null}
          {progress ? (
            <ThemedText type="caption" themeColor="textSecondary">
              {progress}
            </ThemedText>
          ) : null}
        </View>
      </Pressable>
      <Chip label={statusText(tab, item.status)} selected={done} onPress={busy ? undefined : () => onSetDone(item, !done)} />
    </View>
  );
});

const styles = StyleSheet.create({
  grow: { flexGrow: 1 },
  search: { paddingHorizontal: Spacing.three },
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
  track: { marginTop: Spacing.one },
});
