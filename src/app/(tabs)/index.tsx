import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { useNetworkState } from 'expo-network';
import { router, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Alert, AppState, FlatList, Platform, Pressable, RefreshControl, StyleSheet, Text, View, useWindowDimensions } from 'react-native';

import { ArticleRow, FAVORITE } from '@/components/article-row';
import { BOOK_ROW_HEIGHT, BookCover, BookSpine, Cta, Ornament, PullOutSheet, bookSpineWidth, useCoverWidth } from '@/components/gloss/book';
import { EmptyShelf, ShelfRow, packShelf, type ShelfGroup, type ShelfRowData } from '@/components/gloss/shelf';
import { TopicCard, TopicHeader, type TopicBucket } from '@/components/gloss/topics';
import { toastSaved } from '@/components/save-flow';
import { ArticleRowSkeleton } from '@/components/skeleton';
import { SwipeRow } from '@/components/swipe-row';
import { ThemedText } from '@/components/themed-text';
import { showToast } from '@/components/toast';
import { Chip, ChipRow, Empty, IconButton, Notice, PageHeader, SearchField, Segmented } from '@/components/ui';
import { MaxContentWidth, Spacing, Type } from '@/constants/theme';
import { useAiStatus, useAutoOrganize, useLibraryIndexer } from '@/hooks/use-ai';
import { useFolders, useItems, useLibraryStats, usePendingWrites, useTags } from '@/hooks/use-library';
import { useTheme } from '@/hooks/use-theme';
import { describeError } from '@/lib/api/errors';
import { useSyncNow } from '@/lib/auth/session';
import { findItemIdByUrl, type ItemSummary } from '@/lib/db/items';
import { domainOf, minutesLabel, topicIcon } from '@/lib/gloss/format';
import { bookSpineLook, compareTopics, hueOf, topicFamily, topicLabel, topicOf, type TopicId } from '@/lib/gloss/palette';
import { removeItems, saveLink, setArchived, setFavorited } from '@/lib/library-actions';
import { findUrl } from '@/lib/links';
import { usePrefs, type Prefs } from '@/lib/prefs';

type Tab = 'inbox' | 'archive';
type Mode = Prefs['libraryView'];
type Arrange = Prefs['libraryArrange'];

type ListRow =
  | { type: 'shelf'; key: string; row: ShelfRowData<ItemSummary>; index: number }
  | { type: 'item'; key: string; item: ItemSummary }
  | { type: 'topic'; key: string; bucket: TopicBucket; index: number }
  | { type: 'covers'; key: string; items: ItemSummary[] };

const PAD = Spacing.three;

/**
 * Library as a bookshelf (Gloss, web `library-home.tsx`): spines grouped by tag on planks, tag cards,
 * or the classic list. Tapping a spine takes the book down — its cover and a details page — and
 * "Read in Kami" opens the reader.
 */
export default function LibraryScreen() {
  const theme = useTheme();
  const params = useLocalSearchParams<{ folder?: string; tag?: string }>();
  const mode = usePrefs((s) => s.prefs.libraryView);
  const arrange = usePrefs((s) => s.prefs.libraryArrange);
  const setPrefs = usePrefs((s) => s.setPrefs);
  const [tab, setTab] = useState<Tab>('inbox');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [folderId, setFolderId] = useState<string | null>(null);
  const [tag, setTag] = useState<string | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [topic, setTopic] = useState<TopicId | 'all'>('all');
  const [topicPage, setTopicPage] = useState<TopicId | null>(null);
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set());
  const [refreshing, setRefreshing] = useState(false);
  const [picked, setPicked] = useState<ItemSummary | null>(null);
  const selecting = selected.size > 0;

  // Opened from Folders & tags with a filter.
  const [applied, setApplied] = useState<string | null>(null);
  const incoming = `${params.folder ?? ''}|${params.tag ?? ''}`;
  if (incoming !== '|' && incoming !== applied) {
    setApplied(incoming);
    setTab('inbox');
    setFolderId(params.folder ?? null);
    setTag(params.tag ?? null);
    setFiltersOpen(true);
  }

  const { data: items, error } = useItems({ view: tab, favorited: favoritesOnly, folderId, tag: tag ?? undefined, query: deferredQuery });
  const { data: stats } = useLibraryStats();
  const { data: folders } = useFolders();
  const { data: tags } = useTags();
  const { data: pending } = usePendingWrites();
  const network = useNetworkState();
  const offline = network.isConnected === false;
  const syncNow = useSyncNow();
  const ai = useAiStatus();
  useLibraryIndexer();
  useAutoOrganize();

  const { width: screenWidth } = useWindowDimensions();
  const rowWidth = Math.min(screenWidth, MaxContentWidth) - PAD * 2;

  const topicById = useMemo(() => new Map((items ?? []).map((it) => [it.id, topicOf(it)])), [items]);

  const buckets: TopicBucket[] = useMemo(() => {
    const by = new Map<TopicId, ItemSummary[]>();
    for (const it of items ?? []) {
      const t = topicById.get(it.id)!;
      const list = by.get(t);
      if (list) list.push(it);
      else by.set(t, [it]);
    }
    return [...by.keys()].sort(compareTopics).map((t) => ({ topic: t, items: by.get(t)! }));
  }, [items, topicById]);

  // A chip or tag page for a tag that just emptied (search, archive) falls back to All.
  if (topic !== 'all' && items && !buckets.some((b) => b.topic === topic)) setTopic('all');
  if (topicPage && items && !buckets.some((b) => b.topic === topicPage)) setTopicPage(null);

  const shelfRows = useMemo(() => {
    if (!items?.length) return [];
    const scoped = topic === 'all' ? items : items.filter((it) => topicById.get(it.id) === topic);
    let groups: ShelfGroup<ItemSummary>[];
    if (topic === 'all' && arrange === 'topic') {
      groups = buckets.map((b) => ({
        id: b.topic,
        items: b.items,
        label: { label: topicLabel(b.topic, b.items[0]?.tags), count: b.items.length, color: topicFamily(b.topic).dark, icon: topicIcon(b.topic) },
      }));
    } else {
      const sorted = [...scoped];
      if (arrange === 'colour') sorted.sort((a, b) => hueOf(bookSpineLook(a, topicById.get(a.id)!).color) - hueOf(bookSpineLook(b, topicById.get(b.id)!).color));
      else if (arrange === 'length') sorted.sort((a, b) => b.readingMinutes - a.readingMinutes);
      groups = [{ id: String(topic), items: sorted }];
    }
    return packShelf(groups, rowWidth, (it) => it.id, (it) => bookSpineWidth(it, topicById.get(it.id) ?? 'unsorted'), 30);
  }, [items, buckets, topic, arrange, topicById, rowWidth]);

  const rows: ListRow[] = useMemo(() => {
    if (!items) return [];
    if (mode === 'shelf') return shelfRows.map((row, index) => ({ type: 'shelf', key: `s:${row.key}`, row, index }));
    if (mode === 'tags') {
      if (topicPage) {
        const list = buckets.find((b) => b.topic === topicPage)?.items ?? [];
        const pairs: ListRow[] = [];
        for (let i = 0; i < list.length; i += 2) pairs.push({ type: 'covers', key: `c:${list[i]!.id}`, items: list.slice(i, i + 2) });
        return pairs;
      }
      return buckets.map((bucket, index) => ({ type: 'topic', key: `t:${bucket.topic}`, bucket, index }));
    }
    return items.map((item) => ({ type: 'item', key: item.id, item }));
  }, [items, mode, shelfRows, buckets, topicPage]);

  const setMode = (next: Mode) => {
    setPrefs({ libraryView: next });
    setSelected(new Set());
  };
  const toggle = useCallback(
    (id: string) =>
      setSelected((s) => {
        const next = new Set(s);
        if (!next.delete(id)) next.add(id);
        return next;
      }),
    [],
  );
  const done = () => setSelected(new Set());
  const selectedIds = useMemo(() => [...selected], [selected]);
  const open = (id: string) => router.push({ pathname: '/article/[id]', params: { id } });
  // List rows: a tap toggles while selecting, else opens the article.
  const press = useCallback(
    (id: string) => (selecting ? toggle(id) : router.push({ pathname: '/article/[id]', params: { id } })),
    [selecting, toggle],
  );

  const refresh = async () => {
    setRefreshing(true);
    try {
      await syncNow();
    } catch (e) {
      Alert.alert('Could not refresh', describeError(e, 'Check your connection and try again.'));
    } finally {
      setRefreshing(false);
    }
  };

  const remove = () =>
    Alert.alert('Delete articles?', `${selected.size} selected. This also removes their highlights.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          void removeItems(selectedIds);
          done();
        },
      },
    ]);

  const filtered = !!(deferredQuery || tag || folderId || favoritesOnly);
  const emptyHint =
    tab === 'archive'
      ? 'Archive a piece after you finish it. It will wait here.'
      : deferredQuery
        ? `Nothing on the shelves matches “${deferredQuery}”.`
        : filtered
          ? 'Nothing here with these filters.'
          : 'Save a blog or X article and it lands on a shelf here. Tap + or share a link to KAMI.';
  const animateKey = `${tab}|${topic}|${arrange}|${folderId}|${tag}|${favoritesOnly}|${mode}`;

  const header = (
    <View>
      <PageHeader
        eyebrow="Personal library"
        icon="library-outline"
        title={selecting ? `${selected.size} selected` : 'Your library'}
        stats={
          stats && !selecting
            ? [
                { value: stats.total, label: stats.total === 1 ? 'essay or paper' : 'essays and papers' },
                { value: stats.tags, label: stats.tags === 1 ? 'tag' : 'tags' },
                stats.minutes < 60 ? { value: stats.minutes, label: 'minutes of reading' } : { value: Math.round(stats.minutes / 60), label: 'hours of reading' },
                { value: stats.inProgress, label: 'in progress' },
                { value: stats.archived, label: 'read' },
              ]
            : undefined
        }
        right={
          selecting ? (
            <>
              <IconButton
                name={tab === 'archive' ? 'arrow-undo-outline' : 'archive-outline'}
                label={tab === 'archive' ? 'Move to inbox' : 'Archive'}
                onPress={() => {
                  void setArchived(selectedIds, tab !== 'archive');
                  done();
                }}
              />
              <IconButton
                name="star-outline"
                label="Favorite"
                onPress={() => {
                  void setFavorited(selectedIds, true);
                  done();
                }}
              />
              <IconButton name="trash-outline" label="Delete" onPress={remove} />
              <IconButton name="close" label="Cancel selection" onPress={done} />
            </>
          ) : (
            <>
              {ai.enabled ? <IconButton name="sparkles-outline" label="Ask your library" onPress={() => router.push('/ai/ask')} /> : null}
              <IconButton name="add-circle-outline" label="Save a link" onPress={() => router.push('/add')} />
            </>
          )
        }
      />
      {ai.enabled && !selecting ? (
        <Pressable
          accessibilityRole="link"
          onPress={() => router.push('/ai/recap')}
          style={({ pressed }) => [styles.recap, { backgroundColor: theme.surface, borderColor: theme.border, opacity: pressed ? 0.7 : 1 }]}>
          <Ionicons name="sparkles" size={15} color={theme.accentRed} />
          <ThemedText type="smallBold" style={styles.flex}>
            Your week in reading
          </ThemedText>
          <Ionicons name="chevron-forward" size={16} color={theme.textSecondary} />
        </Pressable>
      ) : null}
      {offline ? (
        <View style={styles.notice}>
          <Notice icon="cloud-offline-outline" text="Offline — your saved articles still open. Changes sync when you're back." />
        </View>
      ) : pending ? (
        <View style={styles.notice}>
          <Notice icon="cloud-upload-outline" text={`${pending} change${pending === 1 ? '' : 's'} waiting to sync`} />
        </View>
      ) : null}
      {selecting ? null : <CopiedLinkBanner />}

      <View style={styles.toolbar}>
        <Segmented<Mode>
          label="Library view"
          stretch
          value={mode}
          onChange={setMode}
          options={[
            { id: 'shelf', label: 'Shelf', icon: 'layers-outline' },
            { id: 'tags', label: 'Tags', icon: 'grid-outline' },
            { id: 'list', label: 'List', icon: 'list-outline' },
          ]}
        />
        <SearchField value={query} onChangeText={setQuery} placeholder="Search titles, authors, notes" />
        <View style={styles.toolRow}>
          <Segmented<Tab>
            size="sm"
            label="On the shelf or finished"
            value={tab}
            onChange={(t) => {
              setTab(t);
              setTopicPage(null);
            }}
            options={[
              { id: 'inbox', label: `On the shelf${stats ? ` ${stats.inbox}` : ''}` },
              { id: 'archive', label: `Finished${stats ? ` ${stats.archived}` : ''}` },
            ]}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: filtersOpen }}
            accessibilityLabel="Folders and tags"
            onPress={() => setFiltersOpen((v) => !v)}
            style={[
              styles.ghost,
              { borderColor: filtersOpen || filtered ? theme.text : theme.border, backgroundColor: filtersOpen ? theme.text : theme.surface },
            ]}>
            <Ionicons name="options-outline" size={15} color={filtersOpen ? theme.onAccent : theme.text} />
            {filtered && !filtersOpen ? <View style={[styles.dot, { backgroundColor: theme.accentRed }]} /> : null}
          </Pressable>
        </View>
      </View>

      {filtersOpen ? (
        <ChipRow>
          <Chip label="Favorites" icon="star" selected={favoritesOnly} onPress={() => setFavoritesOnly((v) => !v)} />
          {(folders ?? []).map((f) => (
            <Chip key={f.id} label={f.name} icon="folder-outline" selected={folderId === f.id} onPress={() => setFolderId(folderId === f.id ? null : f.id)} />
          ))}
          {(tags ?? []).map((t) => (
            <Chip
              key={t.tag}
              label={`#${t.tag}`}
              count={t.count}
              selected={tag?.toLowerCase() === t.tag.toLowerCase()}
              onPress={() => setTag(tag?.toLowerCase() === t.tag.toLowerCase() ? null : t.tag)}
            />
          ))}
          <Chip label="Organise…" icon="create-outline" onPress={() => router.push('/library/organize')} />
        </ChipRow>
      ) : null}

      {mode === 'shelf' && buckets.length > 0 ? (
        <>
          <ChipRow>
            <Chip label="All" count={items?.length} selected={topic === 'all'} onPress={() => setTopic('all')} />
            {buckets.map((b) => (
              <Chip
                key={b.topic}
                label={topicLabel(b.topic, b.items[0]?.tags)}
                count={b.items.length}
                icon={topicIcon(b.topic)}
                color={topicFamily(b.topic)}
                selected={topic === b.topic}
                onPress={() => setTopic(topic === b.topic ? 'all' : b.topic)}
              />
            ))}
          </ChipRow>
          <View style={styles.arrange}>
            <ThemedText type="small" themeColor="textSecondary">
              Arrange by
            </ThemedText>
            <Segmented<Arrange>
              size="sm"
              label="Arrange by"
              value={arrange}
              onChange={(a) => setPrefs({ libraryArrange: a })}
              options={[
                { id: 'topic', label: 'Tag' },
                { id: 'colour', label: 'Colour' },
                { id: 'recent', label: 'Recent' },
                { id: 'length', label: 'Length' },
              ]}
            />
          </View>
        </>
      ) : null}

      {mode === 'tags' && topicPage ? (
        <View style={styles.pad}>
          <TopicHeader topic={topicPage} items={buckets.find((b) => b.topic === topicPage)?.items ?? []} onBack={() => setTopicPage(null)} />
        </View>
      ) : null}
      <View style={{ height: Spacing.three }} />
    </View>
  );

  const empty =
    items === undefined ? (
      error ? (
        <Empty icon="alert-circle-outline" title="Could not load your library" hint={error.message} />
      ) : (
        <ArticleRowSkeleton />
      )
    ) : mode === 'list' ? (
      <Empty icon="library-outline" title={tab === 'archive' ? 'Nothing archived' : filtered ? 'No matches' : 'Your inbox is empty'} hint={emptyHint} />
    ) : (
      <EmptyShelf title={filtered ? 'Nothing on this shelf' : 'An empty shelf'} hint={emptyHint} />
    );

  const coverWidth = (rowWidth - Spacing.three) / 2;

  return (
    <SafeAreaView edges={['top']} style={[styles.flex, { backgroundColor: theme.background }]}>
      <FlatList
        key={mode}
        data={rows}
        keyExtractor={(r) => r.key}
        extraData={animateKey}
        style={styles.flex}
        contentContainerStyle={[styles.content, rows.length ? null : styles.grow]}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        ListFooterComponent={
          mode === 'shelf' && rows.length ? (
            <ThemedText type="caption" themeColor="textSecondary" style={styles.hint}>
              Tap a spine to take it down.
            </ThemedText>
          ) : null
        }
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={theme.textSecondary} />}
        renderItem={({ item: row }) => {
          if (row.type === 'shelf') {
            return (
              <View style={styles.pad}>
                <ShelfRow
                  key={animateKey}
                  row={row.row}
                  index={row.index}
                  height={BOOK_ROW_HEIGHT}
                  animate={row.index < 4}
                  label={(it) => `${it.title}${it.author ? ` by ${it.author}` : ''}, ${minutesLabel(it.readingMinutes)}`}
                  renderSpine={(it) => <BookSpine item={it} topic={topicById.get(it.id) ?? 'unsorted'} />}
                  onPick={setPicked}
                />
              </View>
            );
          }
          if (row.type === 'topic') {
            return (
              <View style={[styles.pad, styles.cardGap]}>
                <TopicCard bucket={row.bucket} index={row.index} onOpen={() => setTopicPage(row.bucket.topic)} />
              </View>
            );
          }
          if (row.type === 'covers') {
            return (
              <View style={[styles.pad, styles.coverRow]}>
                {row.items.map((it) => (
                  <Pressable
                    key={it.id}
                    accessibilityRole="button"
                    accessibilityLabel={`${it.title}${it.author ? ` by ${it.author}` : ''}`}
                    onPress={() => setPicked(it)}
                    style={({ pressed }) => [{ width: coverWidth, transform: [{ scale: pressed ? 0.97 : 1 }] }]}>
                    <BookCover item={it} topic={topicById.get(it.id) ?? 'unsorted'} width={coverWidth} />
                    <View style={styles.coverMeta}>
                      <ThemedText type="caption" themeColor="textSecondary">
                        {minutesLabel(it.readingMinutes)}
                        {it.archived ? ' · Read' : ''}
                      </ThemedText>
                      {it.favorited ? <Ionicons name="star" size={12} color={FAVORITE} accessibilityLabel="Favorite" /> : null}
                    </View>
                  </Pressable>
                ))}
              </View>
            );
          }
          return <Row item={row.item} selecting={selecting} selected={selected.has(row.item.id)} onOpen={press} onToggle={toggle} />;
        }}
      />
      {picked ? (
        <BookSheet
          item={(items ?? []).find((it) => it.id === picked.id) ?? picked}
          topic={topicById.get(picked.id) ?? topicOf(picked)}
          onClose={() => setPicked(null)}
          onRead={(id) => {
            setPicked(null);
            open(id);
          }}
        />
      ) : null}
    </SafeAreaView>
  );
}

/** The taken-down book: cover, then a page with its tag, title, summary, progress and actions. */
function BookSheet({ item, topic, onClose, onRead }: { item: ItemSummary; topic: TopicId; onClose: () => void; onRead: (id: string) => void }) {
  const theme = useTheme();
  const fam = topicFamily(topic);
  const coverWidth = useCoverWidth();
  const [loading, setLoading] = useState(false);
  const year = new Date(item.published ?? item.savedAt).getFullYear();
  const url = item.canonicalUrl || item.url;
  const domain = domainOf(url);
  const extraTags = item.tags.filter((t) => t.toLowerCase() !== topic).slice(0, 3);
  const hl = item.highlights.length;
  const progress = item.archived ? 'Finished' : hl > 0 ? `In progress · ${hl} highlight${hl === 1 ? '' : 's'}` : 'Not started';
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  return (
    <PullOutSheet visible onClose={onClose} cover={<BookCover item={item} topic={topic} width={coverWidth} />}>
      {[
        <View key="chips" style={styles.sheetChips}>
          <View style={[styles.tagPill, { backgroundColor: fam.tint }]}>
            <Ionicons name={topicIcon(topic)} size={12} color={fam.dark} />
            <Text style={[styles.tagPillText, { color: fam.dark }]}>{topicLabel(topic, item.tags)}</Text>
          </View>
          <ThemedText type="small" themeColor="textSecondary">
            {Number.isFinite(year) ? `${year} · ` : ''}
            {minutesLabel(item.readingMinutes)}
          </ThemedText>
        </View>,
        <View key="title">
          <ThemedText type="title" style={styles.sheetTitle}>
            {item.title}
          </ThemedText>
          {item.author || item.siteName ? (
            <ThemedText type="serif" themeColor="textSoft" style={styles.sheetAuthor}>
              {item.author || item.siteName}
            </ThemedText>
          ) : null}
        </View>,
        <Ornament key="orn" color={fam.mid} />,
        item.excerpt ? (
          <ThemedText key="sum" type="serif" themeColor="textSoft" numberOfLines={5} style={styles.excerpt}>
            {item.excerpt}
          </ThemedText>
        ) : null,
        extraTags.length ? (
          <View key="tags" style={styles.extraTags}>
            {extraTags.map((t) => (
              <View key={t} style={[styles.extraTag, { borderColor: theme.border }]}>
                <ThemedText type="caption" themeColor="textSoft">
                  {t}
                </ThemedText>
              </View>
            ))}
          </View>
        ) : null,
        <View key="progress" style={[styles.progressLine, { borderTopColor: theme.border }]}>
          <ThemedText type="small" themeColor="textSecondary">
            {progress}
          </ThemedText>
        </View>,
        <Cta
          key="cta"
          label="Read in Kami"
          loadingLabel="Bringing it in…"
          loading={loading}
          onPress={() => {
            setLoading(true);
            timer.current = setTimeout(() => onRead(item.id), 320);
          }}
        />,
        <View key="foot" style={styles.sheetFoot}>
          <View style={styles.footLeft}>
            {domain ? (
              <Pressable accessibilityRole="link" onPress={() => void WebBrowser.openBrowserAsync(url)} hitSlop={6} style={styles.flexShrink}>
                <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                  {domain} ↗
                </ThemedText>
              </Pressable>
            ) : null}
            <IconButton
              name={item.favorited ? 'star' : 'star-outline'}
              color={item.favorited ? FAVORITE : theme.textSecondary}
              label={item.favorited ? 'Remove from favorites' : 'Add to favorites'}
              onPress={() => void setFavorited([item.id], !item.favorited)}
            />
            <Pressable
              accessibilityRole="button"
              hitSlop={6}
              onPress={() => {
                void setArchived([item.id], !item.archived);
                showToast(item.archived ? 'Back on the shelf' : 'Marked as finished');
                onClose();
              }}>
              <ThemedText type="small" themeColor="textSecondary">
                {item.archived ? 'Unarchive' : 'Archive'}
              </ThemedText>
            </Pressable>
          </View>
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
  item: ItemSummary;
  selecting: boolean;
  selected: boolean;
  onOpen: (id: string) => void;
  onToggle: (id: string) => void;
};

const Row = memo(function Row({ item, selecting, selected, onOpen, onToggle }: RowProps) {
  const theme = useTheme();
  const swiped = useRef(0);
  // A swipe can end in a tap (mouse release on web); ignore taps right after one.
  const unlessSwiped = (fn: (id: string) => void) => () => {
    if (Date.now() - swiped.current > 500) fn(item.id);
  };
  return (
    <SwipeRow
      enabled={!selecting}
      onSwipeStart={() => (swiped.current = Date.now())}
      left={{
        icon: item.favorited ? 'star-outline' : 'star',
        label: item.favorited ? 'Unfavorite' : 'Favorite',
        color: FAVORITE,
        onAction: () => void setFavorited([item.id], !item.favorited),
      }}
      right={{
        icon: item.archived ? 'arrow-undo-outline' : 'archive-outline',
        label: item.archived ? 'Inbox' : 'Archive',
        color: theme.success,
        onAction: () => void setArchived([item.id], !item.archived),
      }}>
      <View style={{ backgroundColor: theme.background }}>
        <ArticleRow article={item} selecting={selecting} selected={selected} onPress={unlessSwiped(onOpen)} onLongPress={unlessSwiped(onToggle)} />
      </View>
    </SwipeRow>
  );
});

/** The unsaved link on the clipboard (Android / web), `true` when iOS reports a URL, else false. */
async function copiedLink(): Promise<string | boolean> {
  try {
    if (Platform.OS === 'ios') return await Clipboard.hasUrlAsync();
    const url = findUrl(await Clipboard.getStringAsync());
    return url && !(await findItemIdByUrl(url)) ? url : false;
  } catch {
    return false;
  }
}

/**
 * "Save the link you copied?" On iOS only the presence of a URL is checked (reading the clipboard
 * would show the paste prompt), so the link itself is read when the user taps Save.
 */
function CopiedLinkBanner() {
  const theme = useTheme();
  const enabled = usePrefs((s) => s.prefs.detectClipboard);
  const [link, setLink] = useState<string | boolean>(false);
  const [dismissed, setDismissed] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    const check = () => void copiedLink().then(setLink);
    check();
    const app = AppState.addEventListener('change', (s) => s === 'active' && check());
    // Not available on web; there the foreground check is enough.
    const clip =
      Platform.OS === 'web'
        ? null
        : Clipboard.addClipboardListener(() => {
            setDismissed(false);
            check();
          });
    return () => {
      app.remove();
      if (clip) Clipboard.removeClipboardListener(clip);
    };
  }, [enabled]);

  if (!enabled || !link || dismissed) return null;

  const save = async () => {
    setSaving(true);
    const url = typeof link === 'string' ? link : findUrl(await Clipboard.getStringAsync().catch(() => ''));
    if (!url) {
      setSaving(false);
      setDismissed(true);
      return Alert.alert('No link on the clipboard', 'Copy a web address and try again.');
    }
    const res = await saveLink(url);
    setSaving(false);
    setDismissed(true);
    if (!res.ok) return Alert.alert('Could not save', res.error);
    router.push({ pathname: '/article/[id]', params: { id: res.id } });
    toastSaved(res, { opened: true });
  };

  const host = typeof link === 'string' ? domainOf(link) : '';

  return (
    <View style={[styles.banner, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <Ionicons name="link-outline" size={18} color={theme.text} />
      <ThemedText type="small" style={styles.flex} numberOfLines={1}>
        Save the link you copied{host ? ` from ${host}` : ''}?
      </ThemedText>
      <Pressable accessibilityRole="button" onPress={save} disabled={saving} hitSlop={8} style={[styles.bannerSave, { backgroundColor: theme.accent }]}>
        <ThemedText type="smallBold" style={{ color: theme.onAccent }}>
          {saving ? 'Saving…' : 'Save'}
        </ThemedText>
      </Pressable>
      <IconButton name="close" label="Not now" color={theme.textSecondary} onPress={() => setDismissed(true)} />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  flexShrink: { flexShrink: 1 },
  grow: { flexGrow: 1 },
  content: { width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center', paddingBottom: Spacing.five },
  pad: { paddingHorizontal: PAD },
  notice: { paddingHorizontal: PAD, paddingBottom: Spacing.one },
  recap: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, marginHorizontal: PAD, marginBottom: Spacing.two, paddingHorizontal: Spacing.three, height: 44, borderRadius: 999, borderWidth: 1 },
  toolbar: { paddingHorizontal: PAD, paddingTop: Spacing.three, gap: Spacing.three },
  toolRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  ghost: { width: 40, height: 34, borderRadius: 999, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  dot: { position: 'absolute', top: 6, right: 9, width: 6, height: 6, borderRadius: 3 },
  arrange: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingHorizontal: PAD, flexWrap: 'wrap' },
  hint: { textAlign: 'center', marginTop: Spacing.four },
  cardGap: { marginBottom: Spacing.three },
  coverRow: { flexDirection: 'row', gap: Spacing.three, marginBottom: Spacing.four },
  coverMeta: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 },
  sheetChips: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Spacing.two },
  tagPill: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 24, paddingHorizontal: 10, borderRadius: 999 },
  tagPillText: { fontFamily: Type.sansMedium, fontSize: 13 },
  sheetTitle: { fontSize: 28, lineHeight: 32 },
  sheetAuthor: { marginTop: 6, fontFamily: Type.displayItalic },
  excerpt: { fontFamily: Type.display, fontSize: 16, lineHeight: 24 },
  extraTags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  extraTag: { height: 24, paddingHorizontal: 10, borderRadius: 999, borderWidth: 1, justifyContent: 'center' },
  progressLine: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 12 },
  sheetFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  footLeft: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, flexShrink: 1 },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    marginHorizontal: PAD,
    marginTop: Spacing.two,
    paddingLeft: Spacing.three,
    paddingRight: Spacing.one,
    paddingVertical: Spacing.one,
    borderRadius: 16,
    borderWidth: 1,
  },
  bannerSave: { height: 30, paddingHorizontal: 14, borderRadius: 999, justifyContent: 'center' },
});
