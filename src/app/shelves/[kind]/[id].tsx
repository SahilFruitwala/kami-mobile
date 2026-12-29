import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useState, type ReactNode } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Cover } from '@/components/cover';
import { RequireServer } from '@/components/require-server';
import { BookEditSheet } from '@/components/shelves/book-edit';
import { BookProgress } from '@/components/shelves/book-progress';
import { EpisodeTracker } from '@/components/shelves/episode-tracker';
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
import { formatDate, hasDetail, httpUrl, statusText, tabFromSegment } from '@/lib/shelves';

type DetailTab = Exclude<ShelfTab, 'wishlist'>;
const META: Record<DetailTab, { label: string; eyebrow: string }> = {
  movie: { label: 'Movies', eyebrow: 'Movie shelf' },
  tv: { label: 'Series', eyebrow: 'Series shelf' },
  book: { label: 'Books', eyebrow: 'Book shelf' },
};

/** Full page for one movie, series or book — the mobile twin of web `/shelves/<kind>/<id>`. */
export default function ShelfDetailScreen() {
  const { kind, id } = useLocalSearchParams<{ kind: string; id: string }>();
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
          <Loader tab={tab} id={id} eyebrow={meta.eyebrow} onRemoved={back} />
        ) : (
          <Empty icon="albums-outline" title="Not on your shelf" hint="The link is wrong." />
        )}
      </RequireServer>
      {tab === 'tv' ? <FloatingLinkNotices id={id} /> : null}
    </SafeAreaView>
  );
}

function Loader({ tab, id, eyebrow, onRemoved }: { tab: DetailTab; id: string; eyebrow: string; onRemoved: () => void }) {
  const query = useShelfDetail(tab, id);
  if (query.isPending) return <Empty icon="hourglass-outline" title="Loading…" />;
  if (query.error) return <Empty icon="cloud-offline-outline" title="Could not load this item" hint={describeError(query.error)} />;
  const detail = query.data;
  if (!detail || detail.type === 'wishlist') {
    return <Empty icon="albums-outline" title="Not on your shelf" hint={`This ${tab === 'tv' ? 'series' : tab} was removed, or the link is wrong.`} />;
  }
  return <Detail detail={detail} eyebrow={eyebrow} refreshing={query.isRefetching} onRefresh={() => void query.refetch()} onRemoved={onRemoved} />;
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
  const actions = useShelfItemActions(tab);
  const [editing, setEditing] = useState(false);
  const target = { id: item.id, title: item.title, status: item.status, episodesWatched: detail.type === 'tv' ? detail.item.episodesWatched : null };
  const { labels } = actions;
  const busy = actions.isBusy(item.id);

  const isDone = item.status === 'done';
  const isActive = item.status === 'in_progress';
  const isDropped = item.status === 'abandoned';
  const year = detail.type === 'book' ? detail.item.publishYear : detail.item.releaseYear;
  const byline = detail.type === 'book' ? [detail.item.author, year].filter(Boolean).join(' · ') : year ? String(year) : '';
  const link = httpUrl(item.link);
  const added = formatDate(item.createdAt);
  const finished = formatDate(item.completedAt);
  const statusColor = isDone ? theme.accent : isDropped ? theme.textSecondary : theme.success;

  return (
    <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}>
      <View style={styles.column}>
        <View style={styles.coverWrap}>
          <Cover item={item} width={140} dimmed={isDropped} />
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
          {detail.genres.length ? (
            <View style={styles.wrap}>
              {detail.genres.map((g) => (
                <View key={g} style={[styles.tag, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
                  <ThemedText type="caption">{g}</ThemedText>
                </View>
              ))}
            </View>
          ) : null}
        </View>

        <View style={styles.wrap}>
          {isDropped ? (
            <Button
              icon="refresh"
              label={tab === 'book' ? 'Resume reading' : 'Resume watching'}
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
          {link ? <Button icon="open-outline" kind="plain" label="Open reference" onPress={() => WebBrowser.openBrowserAsync(link)} /> : null}
          {!isDone && !isDropped && tab !== 'movie' ? (
            <Button
              icon="remove-circle-outline"
              kind="plain"
              label={tab === 'book' ? 'Pause book' : 'Drop series'}
              disabled={busy}
              onPress={() => actions.setAbandoned(target, true)}
            />
          ) : null}
          {detail.type === 'book' ? <Button icon="create-outline" kind="plain" label="Edit details" onPress={() => setEditing(true)} /> : null}
          <Button icon="trash-outline" kind="danger" label="Remove" disabled={busy} onPress={() => actions.remove(target, onRemoved)} />
        </View>

        {item.overview ? (
          <ThemedText type="serif" style={[styles.overview, { color: theme.text }]}>
            {item.overview}
          </ThemedText>
        ) : null}

        {detail.type !== 'book' && detail.item.tmdbId != null ? (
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
          <>
            <BookProgress key={`${detail.item.id}:${detail.item.progressPercent}:${detail.item.currentPage}:${detail.item.pageCount}`} book={detail.item} />
          </>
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
            <EpisodeTracker id={detail.item.id} />
          </View>
        ) : null}

        {/* Someone else's tick must never move your habits, so things on a shared shelf can't be linked. */}
        {'shelf' in detail && detail.shelf ? null : <ShelfHabitLinks type={detail.type} id={detail.item.id} />}

        {added || (finished && isDone) ? (
          <View style={[styles.dates, { borderTopColor: theme.border }]}>
            {added ? <DateCell label="Added" value={added} /> : null}
            {finished && isDone ? <DateCell label={labels.done} value={finished} /> : null}
          </View>
        ) : null}
      </View>
      {detail.type === 'book' ? <BookEditSheet visible={editing} book={detail.item} onClose={() => setEditing(false)} /> : null}
    </ScrollView>
  );
}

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
