import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Cover } from '@/components/cover';
import { ThemedText } from '@/components/themed-text';
import { Button, Chip, ChipRow, Empty, Field, NeedsAccount } from '@/components/ui';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useShelfItemActions } from '@/hooks/use-shelf-item-actions';
import { useBookPageCount, useSeasonEpisodes, useShelfDetail, useShelfMutations, useShowSeasons, useWatchProviders } from '@/hooks/use-shelves';
import { useTheme } from '@/hooks/use-theme';
import { shelvesApi } from '@/lib/api/shelves';
import type { BookRow, ShelfDetail, ShelfTab } from '@/lib/api/types';
import { serverReady } from '@/lib/server-ready';
import { formatDate, guessCountry, hasDetail, httpUrl, statusText, tabFromSegment } from '@/lib/shelves';
import { describeError } from '@/lib/api/errors';

type DetailTab = Exclude<ShelfTab, 'wishlist'>;
const META: Record<DetailTab, { label: string; eyebrow: string }> = {
  movie: { label: 'Movies', eyebrow: 'Movie shelf' },
  tv: { label: 'Series', eyebrow: 'Series shelf' },
  book: { label: 'Books', eyebrow: 'Book shelf' },
};
const BAMBOO = '#6E7D6A';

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
      {!serverReady ? (
        <NeedsAccount what="Shelves" />
      ) : tab && meta && hasDetail(tab) ? (
        <Loader tab={tab} id={id} eyebrow={meta.eyebrow} onRemoved={back} />
      ) : (
        <Empty icon="albums-outline" title="Not on your shelf" hint="The link is wrong." />
      )}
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
  const statusColor = isDone ? theme.accent : isDropped ? theme.textSecondary : BAMBOO;

  return (
    <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}>
      <View style={styles.column}>
        <View style={styles.coverWrap}>
          <Cover item={item} width={140} dimmed={isDropped} />
          {isDone ? (
            <View style={[styles.hanko, { backgroundColor: theme.accent }]} accessibilityLabel={labels.done}>
              <Ionicons name="checkmark" size={18} color="#fff" />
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
              label={tab === 'book' ? 'Abandon book' : 'Drop series'}
              disabled={busy}
              onPress={() => actions.setAbandoned(target, true)}
            />
          ) : null}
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
          <BookProgress key={`${detail.item.id}:${detail.item.progressPercent}:${detail.item.currentPage}:${detail.item.pageCount}`} book={detail.item} />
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

        {added || (finished && isDone) ? (
          <View style={[styles.dates, { borderTopColor: theme.border }]}>
            {added ? <DateCell label="Added" value={added} /> : null}
            {finished && isDone ? <DateCell label={labels.done} value={finished} /> : null}
          </View>
        ) : null}
      </View>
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

function Bar({ pct }: { pct: number }) {
  const theme = useTheme();
  return (
    <View style={[styles.track, { backgroundColor: theme.backgroundSelected }]}>
      <View style={{ height: 4, width: `${Math.min(100, Math.max(0, pct))}%`, backgroundColor: pct >= 100 ? theme.accent : BAMBOO }} />
    </View>
  );
}

/* ---------- where to watch ---------- */

function WatchWhere({ tmdbId, kind }: { tmdbId: string; kind: 'movie' | 'tv' }) {
  const theme = useTheme();
  const { data, isPending, isError } = useWatchProviders(tmdbId, kind);
  const [country, setCountry] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);

  if (isPending) return <ActivityIndicator color={theme.textSecondary} style={styles.left} />;
  if (isError || !data?.length) {
    return (
      <ThemedText type="small" themeColor="textSecondary">
        No streaming info available.
      </ThemedText>
    );
  }

  const active = data.find((c) => c.code === (country ?? guessCountry())) ?? data.find((c) => c.code === 'US') ?? data[0];
  const rentOnly = active.streaming.length === 0;
  const list = rentOnly ? active.rent : active.streaming;
  const providerLink = httpUrl(active.link);

  return (
    <View style={styles.watch}>
      <ThemedText type="small" themeColor="textSecondary">
        {list.length ? (rentOnly ? 'Rent or buy on' : 'Stream on') : 'Not streaming here.'}
      </ThemedText>
      <View style={styles.wrap}>
        {list.slice(0, 8).map((p) => (
          <Pressable
            key={p.name}
            accessibilityRole="link"
            accessibilityLabel={p.name}
            disabled={!providerLink}
            onPress={() => providerLink && WebBrowser.openBrowserAsync(providerLink)}
            style={[styles.provider, { borderColor: theme.border, backgroundColor: theme.backgroundElement }]}>
            {p.logo ? <Image source={p.logo} style={styles.providerLogo} /> : null}
            <ThemedText type="caption">{p.name}</ThemedText>
          </Pressable>
        ))}
      </View>
      <Pressable accessibilityRole="button" onPress={() => setPicking((v) => !v)} hitSlop={8}>
        <ThemedText type="small" themeColor="textSecondary">
          {active.name} · <ThemedText type="smallBold" style={{ color: theme.accent }}>{picking ? 'Done' : 'Change'}</ThemedText>
        </ThemedText>
      </Pressable>
      {picking ? (
        <ChipRow>
          {data.map((c) => (
            <Chip
              key={c.code}
              label={c.name}
              selected={c.code === active.code}
              onPress={() => {
                setCountry(c.code);
                setPicking(false);
              }}
            />
          ))}
        </ChipRow>
      ) : null}
    </View>
  );
}

/* ---------- book progress ---------- */

function BookProgress({ book }: { book: BookRow }) {
  const theme = useTheme();
  const { bookProgress } = useShelfMutations();
  const lookup = useBookPageCount(book.id, book.pageCount == null);
  const [mode, setMode] = useState<'pages' | 'percent'>(book.pageCount ? 'pages' : 'percent');
  const [page, setPage] = useState(book.currentPage != null ? String(book.currentPage) : '');
  const [total, setTotal] = useState(book.pageCount != null ? String(book.pageCount) : '');
  const [pct, setPct] = useState(String(book.progressPercent));
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);

  const pageNum = parseInt(page, 10);
  const totalNum = parseInt(total, 10);
  const pctNum = parseInt(pct, 10);
  const preview =
    mode === 'pages'
      ? Number.isFinite(pageNum) && totalNum > 0
        ? Math.min(100, Math.round((pageNum / totalNum) * 100))
        : book.progressPercent
      : Number.isFinite(pctNum)
        ? Math.min(100, Math.max(0, pctNum))
        : book.progressPercent;

  const summary =
    book.currentPage != null && book.pageCount
      ? `Page ${book.currentPage} of ${book.pageCount} · ${book.progressPercent}%`
      : book.progressPercent > 0
        ? `${book.progressPercent}%`
        : 'Not started';

  const save = () => {
    const err = (text: string) => setMessage({ text, error: true });
    let data: Parameters<typeof bookProgress.mutate>[0];
    if (mode === 'pages') {
      if (!(totalNum > 0)) return err('Enter how many pages the book has.');
      if (!Number.isFinite(pageNum) || pageNum < 0) return err("Enter the page you're on.");
      if (pageNum > totalNum) return err(`The book only has ${totalNum} pages.`);
      data = { id: book.id, mode, currentPage: pageNum, pageCount: totalNum };
    } else {
      if (!Number.isFinite(pctNum) || pctNum < 0 || pctNum > 100) return err('Enter a percent from 0 to 100.');
      data = { id: book.id, mode, percent: pctNum };
    }
    setMessage(null);
    bookProgress.mutate(data, {
      onSuccess: (res) =>
        setMessage({
          text: res.status === 'done' ? 'Finished — marked read' : res.percent === 0 ? 'Progress cleared' : `Saved · ${res.percent}%`,
          error: false,
        }),
      onError: (e) => err(describeError(e, "Couldn't save progress.")),
    });
  };

  const step = (d: number) => {
    if (mode === 'pages') setPage(String(Math.max(0, Math.min(totalNum > 0 ? totalNum : Infinity, (Number.isFinite(pageNum) ? pageNum : 0) + d))));
    else setPct(String(Math.max(0, Math.min(100, (Number.isFinite(pctNum) ? pctNum : 0) + d))));
  };

  return (
    <View style={[styles.card, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
      <View style={styles.cardHead}>
        <ThemedText type="caption" themeColor="textSecondary">
          PROGRESS · {summary.toUpperCase()}
        </ThemedText>
      </View>
      <View style={styles.wrap}>
        <Chip label="Pages" selected={mode === 'pages'} onPress={() => setMode('pages')} />
        <Chip label="Percent" selected={mode === 'percent'} onPress={() => setMode('percent')} />
      </View>
      <Bar pct={preview} />
      <View style={styles.stepper}>
        {(mode === 'pages' ? [-10, -1, 1, 10] : [-10, -5, 5, 10]).map((d) => (
          <Button key={d} kind="plain" label={d > 0 ? `+${d}` : `${d}`} onPress={() => step(d)} style={styles.flex} />
        ))}
      </View>
      {mode === 'pages' ? (
        <View style={styles.inline}>
          <Field placeholder="Page" keyboardType="number-pad" value={page} onChangeText={setPage} style={styles.flex} accessibilityLabel="Current page" />
          <ThemedText themeColor="textSecondary">of</ThemedText>
          <Field
            placeholder={lookup.isFetching ? '…' : 'Pages'}
            keyboardType="number-pad"
            value={total}
            onChangeText={setTotal}
            style={styles.flex}
            accessibilityLabel="Page count"
          />
        </View>
      ) : (
        <View style={styles.inline}>
          <Field placeholder="0" keyboardType="number-pad" value={pct} onChangeText={setPct} style={styles.flex} accessibilityLabel="Percent read" />
          <ThemedText themeColor="textSecondary">%</ThemedText>
        </View>
      )}
      <Button label={bookProgress.isPending ? 'Saving…' : 'Save progress'} onPress={save} disabled={bookProgress.isPending} />
      {mode === 'pages' && book.pageCount == null && !total && lookup.isFetched && !lookup.data?.pageCount ? (
        <ThemedText type="small" themeColor="textSecondary">
          Open Library doesn’t list a page count for this book — enter it from your copy.
        </ThemedText>
      ) : null}
      {message ? (
        <ThemedText type="small" themeColor={message.error ? 'danger' : 'textSecondary'}>
          {message.text}
        </ThemedText>
      ) : null}
    </View>
  );
}

/* ---------- episodes ---------- */

function EpisodeTracker({ id }: { id: string }) {
  const theme = useTheme();
  const { data, isPending, error } = useShowSeasons(id);
  const { seasonWatched } = useShelfMutations();
  const [open, setOpen] = useState<number | null>(null);

  if (isPending) return <ActivityIndicator color={theme.textSecondary} style={styles.left} />;
  if (error) {
    return (
      <ThemedText type="small" themeColor="danger">
        {describeError(error)}
      </ThemedText>
    );
  }
  if (!data || data.seasons.length === 0) {
    return (
      <ThemedText type="small" themeColor="textSecondary">
        {data?.hasTmdb === false ? 'No TMDB match on this show, so there’s no episode list to track.' : 'TMDB lists no seasons for this show.'}
      </ThemedText>
    );
  }

  const markSeason = async (season: number, watched: boolean) => {
    const episodes = await shelvesApi.tv.episodes(id, season);
    seasonWatched.mutate({ id, season, numbers: episodes.map((e) => e.number), watched });
  };

  return (
    <View>
      {data.unmatched > 0 ? (
        <ThemedText type="caption" themeColor="textSecondary" style={styles.unmatched}>
          {data.unmatched} watched episode{data.unmatched === 1 ? '' : 's'} don’t match TMDB’s season numbering — they still count toward the
          total but won’t appear ticked below.
        </ThemedText>
      ) : null}
      {data.seasons.map((s) => {
        const expanded = open === s.season;
        const complete = s.episodeCount > 0 && s.watchedCount >= s.episodeCount;
        return (
          <View key={s.season} style={[styles.season, { borderTopColor: theme.border }]}>
            <View style={styles.seasonHead}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded }}
                onPress={() => setOpen(expanded ? null : s.season)}
                style={styles.seasonToggle}>
                <Ionicons name={expanded ? 'chevron-down' : 'chevron-forward'} size={16} color={theme.textSecondary} />
                <View style={styles.flex}>
                  <View style={styles.cardHead}>
                    <ThemedText type="smallBold" numberOfLines={1} style={styles.flex}>
                      {s.name}
                    </ThemedText>
                    <ThemedText type="caption" themeColor="textSecondary">
                      {s.watchedCount}/{s.episodeCount}
                    </ThemedText>
                  </View>
                  <Bar pct={s.episodeCount ? (s.watchedCount / s.episodeCount) * 100 : 0} />
                </View>
              </Pressable>
              {s.episodeCount > 0 ? (
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: complete, disabled: seasonWatched.isPending }}
                  accessibilityLabel={complete ? `Clear ${s.name}` : `Mark ${s.name} watched`}
                  disabled={seasonWatched.isPending}
                  hitSlop={8}
                  onPress={() => void markSeason(s.season, !complete)}
                  style={[styles.box, { borderColor: complete ? theme.accent : theme.border, backgroundColor: complete ? theme.accent : theme.background }]}>
                  {complete ? <Ionicons name="checkmark" size={16} color="#fff" /> : null}
                </Pressable>
              ) : null}
            </View>
            {expanded ? <SeasonEpisodes id={id} season={s.season} /> : null}
          </View>
        );
      })}
    </View>
  );
}

function SeasonEpisodes({ id, season }: { id: string; season: number }) {
  const theme = useTheme();
  const { data: episodes, isPending } = useSeasonEpisodes(id, season);
  const { toggleEpisode, seasonWatched } = useShelfMutations();

  if (isPending) return <ActivityIndicator color={theme.textSecondary} style={styles.left} />;
  if (!episodes?.length) {
    return (
      <ThemedText type="small" themeColor="textSecondary" style={styles.episodes}>
        TMDB lists no episodes for this season.
      </ThemedText>
    );
  }
  const all = episodes.every((e) => e.watched);

  return (
    <View style={styles.episodes}>
      <Pressable
        accessibilityRole="button"
        disabled={seasonWatched.isPending}
        onPress={() => seasonWatched.mutate({ id, season, numbers: episodes.map((e) => e.number), watched: !all })}>
        <ThemedText type="small" style={[styles.seasonAll, { color: theme.accent }]}>
          {all ? 'Clear whole season' : 'Mark whole season watched'}
        </ThemedText>
      </Pressable>
      {episodes.map((e) => (
        <Pressable
          key={e.number}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: e.watched }}
          accessibilityLabel={`S${e.season}E${e.number} ${e.title}`}
          onPress={() => toggleEpisode.mutate({ id, season: e.season, number: e.number })}
          style={styles.episode}>
          <View style={[styles.box, styles.smallBox, { borderColor: e.watched ? theme.accent : theme.border, backgroundColor: e.watched ? theme.accent : theme.background }]}>
            {e.watched ? <Ionicons name="checkmark" size={13} color="#fff" /> : null}
          </View>
          <ThemedText type="caption" themeColor="textSecondary" style={styles.epCode}>
            S{e.season}E{e.number}
          </ThemedText>
          <ThemedText type="small" numberOfLines={1} themeColor={e.watched ? 'textSecondary' : 'text'} style={styles.flex}>
            {e.title}
          </ThemedText>
          {e.airDate ? (
            <ThemedText type="caption" themeColor="textSecondary">
              {e.airDate.slice(0, 4)}
            </ThemedText>
          ) : null}
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  left: { alignSelf: 'flex-start' },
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
  inline: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  tag: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 4, borderWidth: StyleSheet.hairlineWidth },
  overview: { fontWeight: '400', lineHeight: 26 },
  section: { gap: Spacing.two },
  watch: { gap: Spacing.two },
  provider: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingRight: 10, paddingLeft: 4, paddingVertical: 4, borderRadius: 8, borderWidth: StyleSheet.hairlineWidth },
  providerLogo: { width: 24, height: 24, borderRadius: 6 },
  marginalia: { borderLeftWidth: 2, borderRadius: 4, padding: Spacing.three, gap: Spacing.one },
  note: { fontWeight: '400', fontStyle: 'italic' },
  card: { borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, padding: Spacing.three, gap: Spacing.three },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.two },
  track: { height: 4, borderRadius: 2, overflow: 'hidden' },
  stepper: { flexDirection: 'row', gap: Spacing.two },
  unmatched: { marginBottom: Spacing.two },
  season: { borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: Spacing.two },
  seasonHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  seasonToggle: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: 44 },
  seasonAll: { paddingVertical: Spacing.two, fontWeight: '600' },
  episodes: { paddingLeft: Spacing.four, paddingBottom: Spacing.one },
  episode: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: 40 },
  epCode: { minWidth: 48 },
  box: { width: 24, height: 24, borderRadius: 4, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  smallBox: { width: 20, height: 20 },
  dates: { flexDirection: 'row', gap: Spacing.five, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: Spacing.three },
});
