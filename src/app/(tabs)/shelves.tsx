import { Ionicons } from '@expo/vector-icons';
import { router, type Href } from 'expo-router';
import { useMutation } from '@tanstack/react-query';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, FlatList, Pressable, RefreshControl, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Cover } from '@/components/cover';
import { Cta, Ornament, PullOutSheet, useCoverWidth } from '@/components/gloss/book';
import { MEDIA_ROW_HEIGHT, MediaSpine, mediaSpineWidth } from '@/components/gloss/media';
import { EmptyShelf, ShelfRow, packShelf, type ShelfGroup, type ShelfRowData } from '@/components/gloss/shelf';
import { RequireServer } from '@/components/require-server';
import { ThemedText } from '@/components/themed-text';
import { showToast } from '@/components/toast';
import { Button, Chip, ChipRow, Empty, IconButton, PageHeader, ProgressBar, SearchField, Segmented, Sheet, type IconName } from '@/components/ui';
import { MaxContentWidth, Spacing, Type } from '@/constants/theme';
import { useDebounced } from '@/hooks/use-debounced';
import { useShelfItemActions } from '@/hooks/use-shelf-item-actions';
import { useAiStatus } from '@/hooks/use-ai';
import { useShelfCounts, useShelfItems, useShelfMutations } from '@/hooks/use-shelves';
import { useTheme } from '@/hooks/use-theme';
import { aiApi, type ShelfRec } from '@/lib/api/ai';
import { describeError } from '@/lib/api/errors';
import type { ItemStatus, ShelfCard, ShelfTab } from '@/lib/api/types';
import { STATUS_DOT } from '@/lib/gloss/palette';
import { usePrefs, type Prefs } from '@/lib/prefs';
import { SHELF_SEGMENTS, SHELF_TABS, defaultStatus, hasDetail, statusFilters, statusLabels, statusText } from '@/lib/shelves';

type Arrange = 'status' | 'title' | 'year' | 'added';
type ListRow = { type: 'shelf'; key: string; row: ShelfRowData<ShelfCard>; index: number } | { type: 'item'; key: string; item: ShelfCard };

/** Web copy per shelf (`media-shelf-view.tsx`). */
const COPY: Record<ShelfTab, { eyebrow: string; icon: IconName; unit: [string, string]; empty: string }> = {
  movie: { eyebrow: 'Video shelf · VHS', icon: 'film-outline', unit: ['tape', 'tapes'], empty: 'Search TMDB or paste a link to put your first tape on the shelf.' },
  tv: { eyebrow: 'Video shelf · DVD box sets', icon: 'disc-outline', unit: ['box set', 'box sets'], empty: 'Search TMDB or paste a link to shelve your first box set.' },
  book: { eyebrow: 'Book shelf', icon: 'book-outline', unit: ['book', 'books'], empty: 'Search Open Library or paste a link to shelve your first book.' },
  wishlist: { eyebrow: 'Wish shelf', icon: 'gift-outline', unit: ['wish', 'wishes'], empty: 'Paste a product link to wrap your first wish.' },
};

const STATUS_ORDER: ItemStatus[] = ['in_progress', 'to_try', 'done', 'abandoned'];
const PAD = Spacing.three;

export default function ShelvesScreen() {
  return (
    <RequireServer what="Shelves" title="Shelves" eyebrow="Movies, series, books and wishes" icon="albums-outline">
      <Shelves />
    </RequireServer>
  );
}

/**
 * Movies, Series, Books and the Wishlist as Gloss shelves: tapes, box sets, books and wrapped gifts
 * standing on planks, grouped by status. Tap one to take it down; the list view is still a tap away.
 */
function Shelves() {
  const theme = useTheme();
  const view = usePrefs((s) => s.prefs.shelvesView);
  const setPrefs = usePrefs((s) => s.setPrefs);
  const [tab, setTab] = useState<ShelfTab>('movie');
  const [status, setStatus] = useState<ItemStatus | null>(defaultStatus('movie'));
  const [arrange, setArrange] = useState<Arrange>('status');
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<ShelfCard | null>(null);
  const [recsOpen, setRecsOpen] = useState(false);
  const ai = useAiStatus();
  const q = useDebounced(query.trim());

  const counts = useShelfCounts();
  const list = useShelfItems(tab, status, q);
  const items = useMemo(() => list.data?.pages.flat() ?? [], [list.data]);
  const actions = useShelfItemActions(tab);
  const label = SHELF_TABS.find((t) => t.tab === tab)!.label;
  const copy = COPY[tab];
  const labels = statusLabels(tab);
  const shelfCount = counts.data?.[tab];

  const { width: screenWidth } = useWindowDimensions();
  const rowWidth = Math.min(screenWidth, MaxContentWidth) - PAD * 2;

  const switchTab = (t: ShelfTab) => {
    setTab(t);
    setStatus(defaultStatus(t));
    setPicked(null);
  };

  const refresh = () => {
    void counts.refetch();
    void list.refetch();
  };

  const rows: ListRow[] = useMemo(() => {
    if (view === 'list') return items.map((item) => ({ type: 'item', key: item.id, item }));
    const sorted = [...items];
    if (arrange === 'title') sorted.sort((a, b) => a.title.localeCompare(b.title));
    else if (arrange === 'year') sorted.sort((a, b) => (b.year ?? 0) - (a.year ?? 0));
    else if (arrange === 'added') sorted.sort((a, b) => b.createdAt - a.createdAt);
    const groups: ShelfGroup<ShelfCard>[] =
      arrange === 'status' && status === null
        ? STATUS_ORDER.map((s) => {
            const inGroup = sorted.filter((it) => it.status === s);
            return { id: s, items: inGroup, label: { label: statusText(tab, s), count: inGroup.length, color: STATUS_DOT[s] } };
          })
        : [{ id: 'all', items: sorted }];
    return packShelf(groups, rowWidth, (it) => it.id, (it) => mediaSpineWidth(tab, it), 30).map((row, index) => ({ type: 'shelf', key: `s:${row.key}`, row, index }));
  }, [items, view, arrange, status, tab, rowWidth]);

  const animateKey = `${tab}|${status}|${arrange}|${q}`;

  const header = (
    <View>
      <PageHeader
        eyebrow={copy.eyebrow}
        icon={copy.icon}
        title={label}
        right={
          <>
            {ai.enabled && tab !== 'wishlist' ? <IconButton name="sparkles-outline" label="Suggest" onPress={() => setRecsOpen(true)} /> : null}
            <IconButton name="add-circle-outline" label={`Add to ${label}`} onPress={() => router.push({ pathname: '/shelves/add', params: { tab } })} />
          </>
        }
        stats={[
          { value: shelfCount ?? '…', label: shelfCount === 1 ? copy.unit[0] : copy.unit[1] },
          ...(items.length && status === null
            ? [
                { value: items.filter((i) => i.status === 'done').length, label: labels.done.toLowerCase() },
                { value: items.filter((i) => i.status === 'in_progress').length, label: labels.inProgress.toLowerCase() },
                { value: items.filter((i) => i.status === 'to_try').length, label: labels.toTry.toLowerCase() },
              ]
            : []),
        ]}
      />
      <View style={styles.toolbar}>
        <Segmented<ShelfTab>
          label="Shelf"
          stretch
          value={tab}
          onChange={switchTab}
          options={SHELF_TABS.map((t) => ({ id: t.tab, label: t.label }))}
        />
        <SearchField value={query} onChangeText={setQuery} placeholder={`Search ${label.toLowerCase()}`} />
      </View>
      <ChipRow>
        <Chip label="All" selected={status === null} onPress={() => setStatus(null)} />
        {statusFilters(tab).map((s) => (
          <Chip
            key={s}
            label={statusText(tab, s)}
            color={{ dark: STATUS_DOT[s], tint: STATUS_DOT[s] + '26' }}
            icon={STATUS_ICON[s]}
            selected={status === s}
            onPress={() => setStatus(status === s ? null : s)}
          />
        ))}
      </ChipRow>
      <View style={styles.viewRow}>
        <Segmented<Prefs['shelvesView']>
          size="sm"
          label="Shelf view"
          value={view}
          onChange={(v) => setPrefs({ shelvesView: v })}
          options={[
            { id: 'shelf', label: 'Shelf', icon: 'layers-outline' },
            { id: 'list', label: 'List', icon: 'list-outline' },
          ]}
        />
        {view === 'shelf' ? (
          <Segmented<Arrange>
            size="sm"
            label="Arrange by"
            value={arrange}
            onChange={setArrange}
            options={[
              { id: 'status', label: 'Status' },
              { id: 'title', label: 'A–Z' },
              { id: 'year', label: 'Year' },
              { id: 'added', label: 'Added' },
            ]}
          />
        ) : null}
      </View>
      <View style={{ height: Spacing.three }} />
    </View>
  );

  return (
    <SafeAreaView edges={['top']} style={[styles.flex, { backgroundColor: theme.background }]}>
      <FlatList
        key={view}
        data={rows}
        keyExtractor={(r) => r.key}
        extraData={animateKey}
        contentContainerStyle={[styles.content, rows.length ? null : styles.grow]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        ListHeaderComponent={header}
        refreshControl={<RefreshControl refreshing={list.isRefetching && !list.isFetchingNextPage} onRefresh={refresh} tintColor={theme.textSecondary} />}
        onEndReachedThreshold={0.5}
        onEndReached={() => list.hasNextPage && !list.isFetchingNextPage && void list.fetchNextPage()}
        ListEmptyComponent={
          list.isPending ? (
            <Empty icon="hourglass-outline" title="Loading…" />
          ) : list.error ? (
            <Empty icon="cloud-offline-outline" title="Could not load this shelf" hint={describeError(list.error)} />
          ) : view === 'shelf' ? (
            <EmptyShelf title={q || status ? 'Nothing on this shelf' : 'An empty shelf'} hint={q || status ? 'Try a different search or filter.' : copy.empty} />
          ) : (
            <Empty icon="albums-outline" title={q || status ? 'No matches' : 'Empty shelf'} hint={q || status ? 'Try a different search or filter.' : copy.empty} />
          )
        }
        renderItem={({ item: row }) =>
          row.type === 'shelf' ? (
            <View style={styles.pad}>
              <ShelfRow
                key={animateKey}
                row={row.row}
                index={row.index}
                height={MEDIA_ROW_HEIGHT[tab]}
                animate={row.index < 4}
                label={(it) => `${it.title}${it.year ? `, ${it.year}` : ''}, ${statusText(tab, it.status)}`}
                renderSpine={(it) => <MediaSpine tab={tab} item={it} />}
                onPick={setPicked}
              />
            </View>
          ) : (
            <Row tab={tab} item={row.item} busy={actions.isBusy(row.item.id)} onSetDone={actions.setDone} onRemove={actions.remove} />
          )
        }
      />
      {recsOpen && tab !== 'wishlist' ? <RecsSheet key={tab} tab={tab} onClose={() => setRecsOpen(false)} /> : null}
      {picked ? <MediaSheet tab={tab} item={items.find((i) => i.id === picked.id) ?? picked} onClose={() => setPicked(null)} /> : null}
    </SafeAreaView>
  );
}

/** "Suggest": picks from the model based on the shelf, one tap to add (web `ShelfRecs`). */
function RecsSheet({ tab, onClose }: { tab: 'movie' | 'tv' | 'book'; onClose: () => void }) {
  const recs = useMutation({ mutationFn: () => aiApi.recommend(tab) });
  // Ask once when the sheet opens; "More" asks again.
  const started = useRef(false);
  const { mutate } = recs;
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    mutate();
  }, [mutate]);

  return (
    <Sheet visible onClose={onClose} title="Suggested for you">
      {recs.isPending ? (
        <ThemedText type="serif" themeColor="textSecondary" style={styles.italic}>
          Looking over your shelf…
        </ThemedText>
      ) : recs.isError ? (
        <ThemedText type="small" themeColor="danger">
          {describeError(recs.error, 'Could not get suggestions.')}
        </ThemedText>
      ) : recs.data?.recs.length ? (
        recs.data.recs.map((rec) => <RecRow key={rec.title} tab={tab} rec={rec} />)
      ) : (
        <ThemedText type="serif" themeColor="textSecondary">
          No new suggestions this time. Try More.
        </ThemedText>
      )}
      <Button label="More" kind="plain" icon="refresh" disabled={recs.isPending} onPress={() => recs.mutate()} />
    </Sheet>
  );
}

function RecRow({ tab, rec }: { tab: 'movie' | 'tv' | 'book'; rec: ShelfRec }) {
  const { add } = useShelfMutations();
  const [added, setAdded] = useState(false);
  const match = rec.match;
  const save = () => {
    const metadata = Object.fromEntries(Object.entries(match?.metadata ?? {}).filter(([, v]) => v.trim() !== ''));
    add.mutate(
      {
        tab,
        title: rec.title,
        link: match?.link?.trim() || undefined,
        imageUrl: match?.imageUrl?.trim() || undefined,
        metadata: Object.keys(metadata).length ? metadata : undefined,
        status: 'to_try',
      },
      {
        onSuccess: () => {
          setAdded(true);
          showToast(`Added “${rec.title}”`);
        },
        onError: (e) => Alert.alert('Could not add that', describeError(e)),
      },
    );
  };
  return (
    <View style={styles.rec}>
      <Cover item={{ title: rec.title, imageUrl: match?.imageUrl ?? null }} width={48} />
      <View style={styles.text}>
        <ThemedText type="serif" numberOfLines={2}>
          {rec.title}
        </ThemedText>
        {rec.subtitle ? (
          <ThemedText type="caption" themeColor="textSecondary" numberOfLines={1}>
            {rec.subtitle}
          </ThemedText>
        ) : null}
        <ThemedText type="small" themeColor="textSoft">
          {rec.why}
        </ThemedText>
      </View>
      <Chip label={added ? 'Added' : add.isPending ? 'Adding…' : 'Add'} icon={added ? 'checkmark' : 'add'} selected={added} onPress={added || add.isPending ? undefined : save} />
    </View>
  );
}

const STATUS_ICON: Record<ItemStatus, IconName> = {
  to_try: 'bookmark-outline',
  in_progress: 'play-outline',
  done: 'checkmark',
  abandoned: 'close',
};

/** A taken-down tape, box set, book or gift: the poster, then status, overview and actions. */
function MediaSheet({ tab, item, onClose }: { tab: ShelfTab; item: ShelfCard; onClose: () => void }) {
  const theme = useTheme();
  const coverWidth = useCoverWidth(200);
  const { setDone, isBusy } = useShelfItemActions(tab);
  const busy = isBusy(item.id);
  const labels = statusLabels(tab);
  const [opening, setOpening] = useState(false);
  const done = item.status === 'done';
  const sub = [item.subtitle, item.year ? String(item.year) : null].filter(Boolean).join(' · ');
  const progress =
    tab === 'tv' && (item.episodesWatched || item.totalEpisodes)
      ? `${item.episodesWatched ?? 0}${item.totalEpisodes ? ` of ${item.totalEpisodes}` : ''} episodes${item.lastEpisode ? ` · last ${item.lastEpisode}` : ''}`
      : tab === 'book' && item.progressPercent
        ? `${item.progressPercent}% read`
        : null;

  return (
    <PullOutSheet visible onClose={onClose} cover={<Cover item={item} width={coverWidth} />}>
      {[
        <View key="status" style={styles.sheetChips}>
          <View style={[styles.statusPill, { backgroundColor: STATUS_DOT[item.status] + '22' }]}>
            <View style={[styles.statusDot, { backgroundColor: STATUS_DOT[item.status] }]} />
            <Text style={[styles.statusText, { color: theme.text }]}>{statusText(tab, item.status)}</Text>
          </View>
          {sub ? (
            <ThemedText type="small" themeColor="textSecondary" numberOfLines={1} style={styles.flexShrink}>
              {sub}
            </ThemedText>
          ) : null}
        </View>,
        <ThemedText key="title" type="title" style={styles.sheetTitle}>
          {item.title}
        </ThemedText>,
        <Ornament key="orn" color={theme.textSecondary} />,
        item.overview ? (
          <ThemedText key="ov" type="serif" themeColor="textSoft" numberOfLines={6} style={styles.overview}>
            {item.overview}
          </ThemedText>
        ) : null,
        progress ? (
          <View key="progress" style={[styles.progressLine, { borderTopColor: theme.border }]}>
            <ThemedText type="small" themeColor="textSecondary">
              {progress}
            </ThemedText>
          </View>
        ) : null,
        hasDetail(tab) ? (
          <Cta
            key="cta"
            label="Open details"
            loadingLabel="Bringing it in…"
            loading={opening}
            onPress={() => {
              setOpening(true);
              onClose();
              router.push(`/shelves/${SHELF_SEGMENTS[tab]}/${item.id}` as Href);
            }}
          />
        ) : null,
        <View key="foot" style={styles.sheetFoot}>
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => setDone(item, !done)} hitSlop={6} style={styles.footAction}>
            <Ionicons name={done ? 'arrow-undo-outline' : 'checkmark-circle-outline'} size={16} color={theme.textSecondary} />
            <ThemedText type="small" themeColor="textSecondary">
              {done ? labels.markTry : labels.markDone}
            </ThemedText>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={onClose} hitSlop={6}>
            <ThemedText type="small" themeColor="textSecondary">
              Put it back
            </ThemedText>
          </Pressable>
        </View>,
      ].filter(Boolean)}
    </PullOutSheet>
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
  flex: { flex: 1 },
  flexShrink: { flexShrink: 1 },
  grow: { flexGrow: 1 },
  content: { width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center', paddingBottom: Spacing.five },
  pad: { paddingHorizontal: PAD },
  toolbar: { paddingHorizontal: PAD, paddingTop: Spacing.three, gap: Spacing.three },
  viewRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two, paddingHorizontal: PAD },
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
  sheetChips: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  statusPill: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 24, paddingHorizontal: 10, borderRadius: 999 },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  statusText: { fontFamily: Type.sansMedium, fontSize: 13 },
  sheetTitle: { fontSize: 28, lineHeight: 32 },
  overview: { fontFamily: Type.display, fontSize: 16, lineHeight: 24 },
  progressLine: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 12 },
  sheetFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  footAction: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  italic: { fontFamily: Type.displayItalic },
  rec: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.three },
  track: { marginTop: Spacing.one },
});
