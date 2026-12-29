import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';

import { RequireServer } from '@/components/require-server';
import { ThemedText } from '@/components/themed-text';
import { ShelfCover } from '@/components/shelves/shared-cover';
import { NewSharedShelfSheet, ShelfSwitcher } from '@/components/shelves/shared-shelf-parts';
import { SortSheet, sortLabel } from '@/components/shelves/sort-sheet';
import { WishSheet } from '@/components/shelves/wish-sheet';
import { showToast } from '@/components/toast';
import { Button, Chip, ChipRow, Empty, Field, IconButton, ProgressBar, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useDebounced } from '@/hooks/use-debounced';
import { useForgetShelf, useSharedShelf, useSharedShelves } from '@/hooks/use-shared-shelves';
import { useShelfItemActions } from '@/hooks/use-shelf-item-actions';
import { WatchFilterSheet } from '@/components/shelves/watch-filter';
import { useShelfCounts, useShelfItems, useWatchProvidersBatch } from '@/hooks/use-shelves';
import { useShowing } from '@/hooks/use-showing';
import { useTheme } from '@/hooks/use-theme';
import { isApiError } from '@/lib/api/client';
import { describeError } from '@/lib/api/errors';
import type { ItemStatus, ShelfCard, ShelfTab } from '@/lib/api/types';
import { sharedWithText, shelfIdFrom, switcherFor } from '@/lib/shelf-sharing';
import { storage } from '@/lib/storage';
import { filterByService, guessCountry, regionName } from '@/lib/watch';
import {
  SHELF_SEGMENTS,
  SHELF_TABS,
  defaultStatus,
  emptyShelfHint,
  hasDetail,
  parseShelfSort,
  sortNeedsAll,
  sortShelf,
  statusFilters,
  statusText,
  tabFromSegment,
  type ShelfSort,
} from '@/lib/shelves';

export default function ShelvesScreen() {
  return (
    <RequireServer what="Shelves" title="Shelves">
      <Shelves />
    </RequireServer>
  );
}

function Shelves() {
  // The shelf on show lives in the route, so joining or making one can open it (web `?shelf=`).
  const params = useLocalSearchParams<{ tab?: string; shelf?: string }>();
  const navigation = useNavigation<{ setParams: (params: { tab?: ShelfTab; shelf: string }) => void }>();
  /** Set when this is a shared shelf. */
  const shelfId = shelfIdFrom(params.shelf);
  const sharedQuery = useSharedShelf(shelfId);
  const shared = (shelfId && sharedQuery.data) || null;
  const tab = shared?.type ?? tabFromSegment(params.tab) ?? 'movie';
  /** The wish that is open; wishes have no page of their own. */
  const [wish, setWish] = useState<string | null>(null);
  const [status, setStatus] = useState<ItemStatus | null>(defaultStatus(tab));
  const place = `${tab}:${shelfId ?? ''}`;
  const [lastPlace, setLastPlace] = useState(place);
  if (place !== lastPlace) {
    setLastPlace(place);
    setStatus(defaultStatus(tab));
    setWish(null);
  }
  const [query, setQuery] = useState('');
  const q = useDebounced(query.trim());

  // Remembered per device and shelf type, under web's keys.
  const [sorts, setSorts] = useState(
    () => Object.fromEntries(SHELF_TABS.map((t) => [t.tab, parseShelfSort(t.tab, storage.getItem(`kami-${t.tab}-arrange`))])) as Record<ShelfTab, ShelfSort>,
  );
  const sort = sorts[tab];
  const [sortOpen, setSortOpen] = useState(false);
  const pickSort = (next: ShelfSort) => {
    setSorts((cur) => ({ ...cur, [tab]: next }));
    storage.setItem(`kami-${tab}-arrange`, next);
    setSortOpen(false);
  };

  const counts = useShelfCounts();
  const sharedShelves = useSharedShelves();
  const list = useShelfItems(tab, status, q, shelfId, sortNeedsAll(sort, status));
  const actions = useShelfItemActions(tab, shelfId ? (shared?.name ?? 'this shelf') : undefined);
  const pages = list.data?.pages;
  // Someone adding to a shared shelf between two pages can push a row onto both.
  const all = useMemo(() => [...new Map(pages?.flat().map((i) => [i.id, i])).values()], [pages]);
  const [creating, setCreating] = useState(false);
  const [pulling, setPulling] = useState(false);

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
  const items = useMemo(() => {
    const shown = service && providers.data ? filterByService(all, providers.data, country, service) : all;
    return sortShelf(shown, sort, status);
  }, [all, service, providers.data, country, sort, status]);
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

  const ownName = `My ${label.toLowerCase()}`;
  const switcher = switcherFor(sharedShelves.data, tab, shelfId);
  const pickShelf = (id: string | undefined) => navigation.setParams({ tab, shelf: id ?? '' });
  const total = shelfId ? shared?.itemCount : counts.data?.[tab];
  const narrowed = q !== '' || (status !== null && total !== 0);

  /** Just the status filter hides everything, perhaps the one the shelf opened on. */
  const onlyStatus = q === '' && service === null && status !== null && total !== 0;

  const showing = useShowing();
  const forget = useForgetShelf();
  /** Gone, or no longer shared with you. An old copy may still be in hand, so ask the errors first. */
  const lost = shelfId != null && (sharedQuery.data === null || isApiError(list.error, 404));
  useEffect(() => {
    if (!lost || !showing) return;
    navigation.setParams({ tab, shelf: '' });
    forget(shelfId);
    showToast('That shelf was deleted, or isn’t shared with you any more.');
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per lost shelf; the rest is stable or new each render
  }, [lost, showing, shelfId]);

  const refresh = () => {
    setPulling(true);
    const asked = [list.refetch(), counts.refetch(), sharedShelves.refetch(), ...(shelfId ? [sharedQuery.refetch()] : [])];
    void Promise.allSettled(asked).then(() => setPulling(false));
  };

  const open = useCallback(
    (item: ShelfCard) => {
      if (!hasDetail(tab)) return setWish(item.id);
      router.push({ pathname: '/shelves/[kind]/[id]', params: { kind: SHELF_SEGMENTS[tab], id: item.id, ...(shelfId ? { shelf: shelfId } : {}) } });
    },
    [tab, shelfId],
  );

  return (
    <Screen
      title="Shelves"
      right={
        <IconButton
          name="add-circle-outline"
          label={`Add to ${label}`}
          onPress={() => router.push({ pathname: '/shelves/add', params: shelfId ? { tab, shelf: shelfId } : { tab } })}
        />
      }>
      <ChipRow>
        {SHELF_TABS.map((t) => {
          const n = counts.data?.[t.tab];
          return <Chip key={t.tab} label={n == null ? t.label : `${t.label} · ${n}`} selected={tab === t.tab} onPress={() => tab !== t.tab && navigation.setParams({ tab: t.tab, shelf: '' })} />;
        })}
      </ChipRow>
      {switcher.show ? (
        <ShelfSwitcher
          ownName={ownName}
          shelves={switcher.shelves}
          current={shelfId}
          canCreate={switcher.canCreate}
          onPick={pickShelf}
          onJoin={() => router.push('/shelves/join')}
          onCreate={() => setCreating(true)}
        />
      ) : null}
      {shared ? (
        <View style={styles.about}>
          <ThemedText type="small" themeColor="textSecondary" style={styles.flex}>
            {!shared.sharingOn ? (
              'Only you can see this shelf, because sharing is switched off for your account.'
            ) : shared.memberCount > 1 ? (
              <>
                <ThemedText type="smallBold">{sharedWithText(shared.members)}</ThemedText> see and change everything here: the same notes, the same
                progress.
              </>
            ) : (
              'Only you can see this shelf so far. Invite people to share it.'
            )}
          </ThemedText>
          <Button
            kind="plain"
            icon="people-outline"
            label={shared.role === 'owner' ? 'Invite' : 'People'}
            onPress={() => router.push({ pathname: '/shelves/shared/[id]', params: { id: shared.id, tab } })}
          />
        </View>
      ) : switcher.show && !shelfId ? (
        <ThemedText type="caption" themeColor="textSecondary" style={styles.only}>
          Only you can see this shelf.
        </ThemedText>
      ) : null}
      <View style={styles.search}>
        <View style={styles.flex}>
          <Field placeholder={`Search ${label.toLowerCase()}`} value={query} onChangeText={setQuery} clearButtonMode="while-editing" returnKeyType="search" />
        </View>
        <IconButton name="swap-vertical-outline" label={`Sort by, now ${sortLabel(sort)}`} active={sort !== 'status'} onPress={() => setSortOpen(true)} />
      </View>
      <ChipRow>
        <Chip label="All" selected={status === null} onPress={() => setStatus(null)} />
        {statusFilters(tab).map((s) => (
          <Chip key={s} label={statusText(tab, s)} selected={status === s} onPress={() => setStatus(status === s ? null : s)} />
        ))}
        {watchable ? <Chip label={service ? `${service} · ${regionName(providers.data, country)}` : 'Where to watch'} selected={service != null} onPress={() => setWatchOpen(true)} /> : null}
      </ChipRow>
      <FlatList
        // A new order starts from the top.
        key={sort}
        data={items}
        keyExtractor={(i) => i.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={items.length ? undefined : styles.grow}
        refreshControl={<RefreshControl refreshing={pulling} onRefresh={refresh} />}
        onEndReachedThreshold={0.5}
        onEndReached={() => list.hasNextPage && !list.isFetchingNextPage && void list.fetchNextPage()}
        ListEmptyComponent={
          list.isPending ? (
            <Empty icon="hourglass-outline" title="Loading…" />
          ) : list.error ? (
            <View style={styles.flex}>
              <Empty icon="cloud-offline-outline" title="Could not load this shelf" hint={describeError(list.error)} />
              <Button label="Try again" kind="plain" onPress={refresh} disabled={list.isFetching} style={styles.retry} />
            </View>
          ) : (
            <Empty
              icon="albums-outline"
              title={onlyStatus ? `Nothing under “${statusText(tab, status)}”` : narrowed ? 'No matches' : 'Empty shelf'}
              hint={onlyStatus ? 'Tap All to see everything on this shelf.' : narrowed ? 'Try a different search or filter.' : emptyShelfHint(tab)}
            />
          )
        }
        renderItem={({ item }) => (
          <Row
            tab={tab}
            shared={shelfId != null}
            item={item}
            busy={actions.isBusy(item.id)}
            onOpen={open}
            onSetDone={actions.setDone}
            onRemove={actions.remove}
          />
        )}
      />
      <SortSheet visible={sortOpen} onClose={() => setSortOpen(false)} tab={tab} sort={sort} onPick={pickSort} />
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
      <NewSharedShelfSheet
        visible={creating}
        type={tab}
        onClose={() => setCreating(false)}
        onCreated={(id) => {
          setCreating(false);
          pickShelf(id);
        }}
      />
      <WishSheet id={wish} sharedShelf={shelfId ? (shared?.name ?? 'this shelf') : undefined} onClose={() => setWish(null)} />
    </Screen>
  );
}

type RowProps = {
  tab: ShelfTab;
  shared: boolean;
  item: ShelfCard;
  busy: boolean;
  onOpen: (item: ShelfCard) => void;
  onSetDone: (item: ShelfCard, done: boolean) => void;
  onRemove: (item: ShelfCard) => void;
};

const Row = memo(function Row({ tab, shared, item, busy, onOpen, onSetDone, onRemove }: RowProps) {
  const theme = useTheme();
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
        accessibilityHint="Opens details. Long press to remove."
        onPress={() => onOpen(item)}
        onLongPress={() => onRemove(item)}
        style={({ pressed }) => [styles.main, { opacity: pressed ? 0.6 : 1 }]}>
        <ShelfCover shared={shared} item={item} width={44} dimmed={item.status === 'abandoned'} />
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
  flex: { flex: 1 },
  grow: { flexGrow: 1 },
  retry: { alignSelf: 'center', marginBottom: Spacing.five },
  about: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, paddingHorizontal: Spacing.three, paddingBottom: Spacing.two },
  only: { paddingHorizontal: Spacing.three, paddingBottom: Spacing.two },
  search: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingHorizontal: Spacing.three },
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
