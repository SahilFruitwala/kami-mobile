import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useState, type ReactNode } from 'react';
import { Linking, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Cover } from '@/components/cover';
import { RequireServer } from '@/components/require-server';
import { BookEditSheet } from '@/components/shelves/book-edit';
import { BookProgress } from '@/components/shelves/book-progress';
import { EpisodeTracker } from '@/components/shelves/episode-tracker';
import { PlaceEditSheet } from '@/components/shelves/place-edit';
import { SharedCover } from '@/components/shelves/shared-cover';
import { SharedItemNote } from '@/components/shelves/shared-shelf-parts';
import { FloatingLinkNotices, ShelfHabitLinks } from '@/components/shelves/shelf-habit-links';
import { WatchWhere } from '@/components/shelves/watch-where';
import { ThemedText } from '@/components/themed-text';
import { Button, Empty } from '@/components/ui';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useShelfItemActions } from '@/hooks/use-shelf-item-actions';
import { useShelfDetail } from '@/hooks/use-shelves';
import { useTheme } from '@/hooks/use-theme';
import { describeError } from '@/lib/api/errors';
import type { ShelfDetail, ShelfTab } from '@/lib/api/types';
import { placeByline, placeLinks } from '@/lib/places';
import { formatDate, hasDetail, httpUrl, statusText, tabFromSegment } from '@/lib/shelves';

type DetailTab = Exclude<ShelfTab, 'wishlist'>;
const META: Record<DetailTab, { label: string; eyebrow: string }> = {
  movie: { label: 'Movies', eyebrow: 'Movie shelf' },
  tv: { label: 'Series', eyebrow: 'Series shelf' },
  book: { label: 'Books', eyebrow: 'Book shelf' },
  place: { label: 'Places', eyebrow: 'Place shelf' },
  restaurant: { label: 'Restaurants', eyebrow: 'Restaurant shelf' },
};

/** Full page for one movie, series, book, place or restaurant — the mobile twin of web `/shelves/<kind>/<id>`. */
export default function ShelfDetailScreen() {
  // `shelf` is there when it was opened from a shared shelf.
  const { kind, id, shelf } = useLocalSearchParams<{ kind: string; id: string; shelf?: string }>();
  const theme = useTheme();
  const tab = tabFromSegment(kind);
  const meta = tab && hasDetail(tab) ? META[tab] : null;
  const back = () => (router.canGoBack() ? router.back() : router.replace('/shelves'));

  return (
    <SafeAreaView edges={['top']} style={[styles.flex, { backgroundColor: theme.background }]}>
      <View style={styles.bar}>
        <Pressable accessibilityRole="button" onPress={back} hitSlop={8} style={styles.backLink}>
          <Ionicons name="chevron-back" size={20} color={theme.textSecondary} />
          <ThemedText type="small" themeColor="textSecondary">
            {meta?.label ?? 'Shelves'}
          </ThemedText>
        </Pressable>
      </View>
      <RequireServer what="Shelves">
        {tab && meta && hasDetail(tab) ? (
          <Loader tab={tab} id={id} fromShared={!!shelf} label={meta.label} eyebrow={meta.eyebrow} onRemoved={back} />
        ) : (
          <Empty icon="albums-outline" title="Not on your shelf" hint="The link is wrong." />
        )}
      </RequireServer>
    </SafeAreaView>
  );
}

type LoaderProps = { tab: DetailTab; id: string; fromShared: boolean; label: string; eyebrow: string; onRemoved: () => void };

function Loader({ tab, id, fromShared, label, eyebrow, onRemoved }: LoaderProps) {
  const query = useShelfDetail(tab, id);
  const [pulling, setPulling] = useState(false);
  const refresh = () => {
    setPulling(true);
    void query.refetch().finally(() => setPulling(false));
  };
  if (query.isPending) return <Empty icon="hourglass-outline" title="Loading…" />;
  if (query.error && !query.data) {
    return (
      <View style={styles.flex}>
        <Empty icon="cloud-offline-outline" title="Could not load this item" hint={describeError(query.error)} />
        <Button label="Try again" kind="plain" onPress={() => void query.refetch()} disabled={query.isFetching} style={styles.retry} />
      </View>
    );
  }
  const detail = query.data;
  if (!detail || detail.type === 'wishlist') {
    const why = fromShared ? 'the shelf isn’t shared with you any more' : 'the link is wrong';
    return (
      <View style={styles.flex}>
        <Empty icon="albums-outline" title="Not on your shelf" hint={`This ${tab === 'tv' ? 'series' : tab} was removed, or ${why}.`} />
        <Button label={`Back to ${label.toLowerCase()}`} kind="plain" onPress={onRemoved} style={styles.retry} />
      </View>
    );
  }
  return <Detail detail={detail} eyebrow={eyebrow} refreshing={pulling} onRefresh={refresh} onRemoved={onRemoved} />;
}

function Detail({
  detail,
  eyebrow,
  refreshing,
  onRefresh,
  onRemoved,
}: {
  detail: Exclude<ShelfDetail, { type: 'wishlist' }>;
  eyebrow: string;
  refreshing: boolean;
  onRefresh: () => void;
  onRemoved: () => void;
}) {
  const theme = useTheme();
  const { item } = detail;
  const tab = detail.type;
  const shelf = detail.shelf ?? null;
  const actions = useShelfItemActions(tab, shelf?.name);
  const [editing, setEditing] = useState(false);
  const target = { id: item.id, title: item.title, status: item.status, episodesWatched: detail.type === 'tv' ? detail.item.episodesWatched : null };
  const { labels } = actions;
  const busy = actions.isBusy(item.id);

  const isDone = item.status === 'done';
  const isActive = item.status === 'in_progress';
  const isDropped = item.status === 'abandoned';
  const place = detail.type === 'place' || detail.type === 'restaurant' ? detail : null;
  const byline = bylineOf(detail);
  const genres = 'genres' in detail ? detail.genres : [];
  const overview = 'overview' in detail.item ? detail.item.overview : null;
  const { maps, reference: link } = place ? placeLinks(place.item) : { maps: null, reference: httpUrl(item.link) };
  const added = formatDate(item.createdAt);
  const finished = formatDate(item.completedAt);
  const statusColor = isDone ? theme.accent : isDropped ? theme.textSecondary : theme.success;

  return (
    <>
      <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}>
        <View style={styles.column}>
          <View style={styles.coverWrap}>
            {shelf ? <SharedCover item={item} width={140} dimmed={isDropped} /> : <Cover item={item} width={140} dimmed={isDropped} />}
            {isDone ? (
              <View style={[styles.hanko, { backgroundColor: theme.accent }]} accessibilityLabel={labels.done}>
                <Ionicons name="checkmark" size={18} color={theme.onAccent} />
              </View>
            ) : null}
          </View>

          <View style={styles.header}>
            <ThemedText type="caption" themeColor="textSecondary" style={styles.eyebrow}>
              {eyebrow.toUpperCase()} ·{' '}
              <ThemedText type="caption" style={{ color: statusColor }}>
                {statusText(tab, item.status).toUpperCase()}
              </ThemedText>
            </ThemedText>
            <ThemedText type="title">{item.title}</ThemedText>
            {byline ? (
              <ThemedText type="serif" themeColor="textSecondary" style={styles.byline}>
                {byline}
              </ThemedText>
            ) : null}
            {genres.length ? (
              <View style={styles.wrap}>
                {genres.map((g) => (
                  <View key={g} style={[styles.tag, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
                    <ThemedText type="caption">{g}</ThemedText>
                  </View>
                ))}
              </View>
            ) : null}
            {shelf ? <SharedItemNote shelf={shelf} /> : null}
          </View>

          <View style={styles.wrap}>
            {isDropped ? (
              <Button
                icon="refresh"
                label={place ? labels.toTry : tab === 'book' ? 'Resume reading' : 'Resume watching'}
                disabled={busy}
                onPress={() => actions.setAbandoned(target, false)}
              />
            ) : (
              <>
                {!isDone && !isActive && tab === 'book' ? (
                  <Button icon="book-outline" kind="plain" label="Start reading" disabled={busy} onPress={() => actions.startReading(target)} />
                ) : null}
                {isDone || isActive ? (
                  <Button
                    kind="plain"
                    label={isActive && tab === 'tv' ? 'Clear progress' : labels.markTry}
                    disabled={busy}
                    onPress={() => actions.setDone(target, false)}
                  />
                ) : null}
                {isDone ? null : <Button icon="checkmark" label={labels.markDone} disabled={busy} onPress={() => actions.setDone(target, true)} />}
              </>
            )}
            {maps ? <Button icon="map-outline" kind="plain" label="Open in Maps" onPress={() => void openMaps(maps)} /> : null}
            {link ? <Button icon="open-outline" kind="plain" label="Open reference" onPress={() => WebBrowser.openBrowserAsync(link)} /> : null}
            {!isDone && !isDropped && tab !== 'movie' ? (
              <Button
                icon="remove-circle-outline"
                kind="plain"
                label={place ? 'Skip it' : tab === 'book' ? 'Pause book' : 'Drop series'}
                disabled={busy}
                onPress={() => actions.setAbandoned(target, true)}
              />
            ) : null}
            {detail.type === 'book' || place ? <Button icon="create-outline" kind="plain" label="Edit details" onPress={() => setEditing(true)} /> : null}
            <Button icon="trash-outline" kind="danger" label="Remove" disabled={busy} onPress={() => actions.remove(target, onRemoved)} />
          </View>

          {place?.item.address ? (
            <Section title="Address">
              <ThemedText type="serif" selectable style={styles.overview}>
                {place.item.address}
              </ThemedText>
            </Section>
          ) : null}

          {overview ? (
            <ThemedText type="serif" style={[styles.overview, { color: theme.text }]}>
              {overview}
            </ThemedText>
          ) : null}

          {(detail.type === 'movie' || detail.type === 'tv') && detail.item.tmdbId != null ? (
            <Section title="Where to watch">
              <WatchWhere tmdbId={String(detail.item.tmdbId)} kind={detail.type} />
            </Section>
          ) : null}

          {item.notes ? (
            <View style={[styles.marginalia, { backgroundColor: theme.backgroundElement, borderLeftColor: theme.accent + '66' }]}>
              <ThemedText type="caption" themeColor="textSecondary">
                MARGINALIA
              </ThemedText>
              <ThemedText type="serif" style={styles.note}>
                {item.notes}
              </ThemedText>
            </View>
          ) : null}

          {detail.type === 'book' ? (
            <BookProgress
              key={`${detail.item.id}:${detail.item.progressPercent}:${detail.item.currentPage}:${detail.item.pageCount}`}
              book={detail.item}
              shared={shelf != null}
            />
          ) : null}

          {detail.type === 'tv' ? (
            <View style={[styles.card, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
              <View style={styles.cardHead}>
                <ThemedText type="caption" themeColor="textSecondary">
                  EPISODES
                </ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {detail.item.episodesWatched}
                  {detail.item.totalEpisodes ? ` / ${detail.item.totalEpisodes}` : ''} watched
                  {detail.item.lastEpisode ? ` · Last ${detail.item.lastEpisode}` : ''}
                </ThemedText>
              </View>
              <EpisodeTracker id={detail.item.id} sharedShelf={shelf?.name} />
            </View>
          ) : null}

          {/* Someone else's tick must never move your habits, so things on a shared shelf can't be linked. */}
          {shelf || detail.type === 'place' || detail.type === 'restaurant' ? null : <ShelfHabitLinks type={detail.type} id={detail.item.id} />}

          {added || (finished && isDone) ? (
            <View style={[styles.dates, { borderTopColor: theme.border }]}>
              {added ? <DateCell label="Added" value={added} /> : null}
              {finished && isDone ? <DateCell label={labels.done} value={finished} /> : null}
            </View>
          ) : null}
        </View>
        {detail.type === 'book' ? <BookEditSheet visible={editing} book={detail.item} onClose={() => setEditing(false)} /> : null}
        {place ? <PlaceEditSheet visible={editing} detail={place} onClose={() => setEditing(false)} /> : null}
      </ScrollView>
      {tab === 'tv' && !shelf ? <FloatingLinkNotices id={item.id} /> : null}
    </>
  );
}

/** The line under the title: author and year, or cuisine, price and rating. */
function bylineOf(detail: Exclude<ShelfDetail, { type: 'wishlist' }>): string {
  if (detail.type === 'place' || detail.type === 'restaurant') return placeByline(detail);
  if (detail.type === 'book') return [detail.item.author, detail.item.publishYear].filter(Boolean).join(' · ');
  return String(detail.item.releaseYear ?? '');
}

/** Through the system, so the Google Maps app opens when it is installed. */
const openMaps = (url: string) => Linking.openURL(url).catch(() => WebBrowser.openBrowserAsync(url));

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <ThemedText type="caption" themeColor="textSecondary">
        {title.toUpperCase()}
      </ThemedText>
      {children}
    </View>
  );
}

function DateCell({ label, value }: { label: string; value: string }) {
  return (
    <View>
      <ThemedText type="caption" themeColor="textSecondary">
        {label.toUpperCase()}
      </ThemedText>
      <ThemedText type="small">{value}</ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  retry: { alignSelf: 'center', marginBottom: Spacing.five },
  bar: { paddingHorizontal: Spacing.three, paddingVertical: Spacing.two },
  backLink: { flexDirection: 'row', alignItems: 'center', gap: 2, minHeight: 32, alignSelf: 'flex-start' },
  content: { paddingHorizontal: Spacing.three, paddingBottom: Spacing.six, alignItems: 'center' },
  column: { width: '100%', maxWidth: MaxContentWidth, gap: Spacing.four },
  coverWrap: { alignSelf: 'center' },
  hanko: { position: 'absolute', top: 10, right: 10, width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  header: { gap: Spacing.two },
  eyebrow: { letterSpacing: 1.2 },
  byline: { fontWeight: '400' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  tag: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 4, borderWidth: StyleSheet.hairlineWidth },
  overview: { fontWeight: '400', lineHeight: 26 },
  section: { gap: Spacing.two },
  marginalia: { borderLeftWidth: 2, borderRadius: 4, padding: Spacing.three, gap: Spacing.one },
  note: { fontWeight: '400', fontStyle: 'italic' },
  card: { borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, padding: Spacing.three, gap: Spacing.three },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.two },
  dates: { flexDirection: 'row', gap: Spacing.five, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: Spacing.three },
});
