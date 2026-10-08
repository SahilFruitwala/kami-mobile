import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Cover } from '@/components/cover';
import { ThemedText } from '@/components/themed-text';
import { Button, Empty, Field, IconButton, Sheet } from '@/components/ui';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useShelfActions } from '@/hooks/use-shelf-actions';
import { useTheme } from '@/hooks/use-theme';
import { episodeKey, formatDate, hasDetail, kindFromSegment, lastEpisode, seriesStatus, statusText, totalEpisodes } from '@/lib/shelves';
import { useStore } from '@/lib/store';
import type { ShelfItem, ShelfKind } from '@/lib/types';

const META: Record<Exclude<ShelfKind, 'wishlist'>, { label: string; eyebrow: string }> = {
  movie: { label: 'Movies', eyebrow: 'Movie shelf' },
  series: { label: 'Series', eyebrow: 'Series shelf' },
  book: { label: 'Books', eyebrow: 'Book shelf' },
};

/** Full page for one movie, series or book — the mobile twin of web `/shelves/<kind>/<id>`. */
export default function ShelfDetailScreen() {
  const { kind: segment, id } = useLocalSearchParams<{ kind: string; id: string }>();
  const theme = useTheme();
  const kind = kindFromSegment(segment);
  const item = useStore((s) => s.shelves.find((i) => i.id === id && i.kind === kind));
  const meta = kind && hasDetail(kind) ? META[kind] : null;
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
      {item && meta ? (
        <Detail item={item} eyebrow={meta.eyebrow} onRemoved={back} />
      ) : (
        <Empty icon="albums-outline" title="Not on your shelf" hint="It was removed, or the link is wrong." />
      )}
    </SafeAreaView>
  );
}

function Detail({ item, eyebrow, onRemoved }: { item: ShelfItem; eyebrow: string; onRemoved: () => void }) {
  const theme = useTheme();
  const { patchShelfItem } = useStore.getState();
  const { labels, setDone, startReading, setAbandoned, remove } = useShelfActions(item);
  const [editingNote, setEditingNote] = useState(false);
  const [note, setNote] = useState('');

  const isDone = item.status === 'done';
  const isActive = item.status === 'active';
  const isDropped = item.status === 'abandoned';
  const byline = [item.creator, item.year].filter(Boolean).join(' · ');
  const added = formatDate(item.createdAt);
  const finished = formatDate(item.completedAt);
  const statusColor = isDone ? theme.accent : isDropped ? theme.textSecondary : '#5F7A4F';

  return (
    <ScrollView contentContainerStyle={styles.content}>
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
            {eyebrow.toUpperCase()} · <ThemedText type="caption" style={{ color: statusColor }}>{statusText(item.kind, item.status).toUpperCase()}</ThemedText>
          </ThemedText>
          <ThemedText type="title">{item.title}</ThemedText>
          {byline ? (
            <ThemedText type="serif" themeColor="textSecondary" style={styles.byline}>
              {byline}
            </ThemedText>
          ) : null}
          {item.genres?.length ? (
            <View style={styles.wrap}>
              {item.genres.map((g) => (
                <View key={g} style={[styles.tag, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
                  <ThemedText type="caption">{g}</ThemedText>
                </View>
              ))}
            </View>
          ) : null}
        </View>

        <View style={styles.wrap}>
          {isDropped ? (
            <Button icon="refresh" label={item.kind === 'book' ? 'Resume reading' : 'Resume watching'} onPress={() => setAbandoned(false)} />
          ) : (
            <>
              {!isDone && !isActive && item.kind === 'book' ? <Button icon="book-outline" kind="plain" label="Start reading" onPress={startReading} /> : null}
              {isDone || isActive ? (
                <Button kind="plain" label={isActive && item.kind === 'series' ? 'Clear progress' : labels.markPlanned} onPress={() => setDone(false)} />
              ) : null}
              {isDone ? null : <Button icon="checkmark" label={labels.markDone} onPress={() => setDone(true)} />}
            </>
          )}
          {item.link ? <Button icon="open-outline" kind="plain" label="Open reference" onPress={() => WebBrowser.openBrowserAsync(item.link!)} /> : null}
          {!isDone && !isDropped && item.kind !== 'movie' ? (
            <Button icon="remove-circle-outline" kind="plain" label={item.kind === 'book' ? 'Abandon book' : 'Drop series'} onPress={() => setAbandoned(true)} />
          ) : null}
          <Button icon="trash-outline" kind="danger" label="Remove" onPress={() => remove(onRemoved)} />
        </View>

        {item.overview ? (
          <ThemedText type="serif" style={[styles.overview, { color: theme.text }]}>
            {item.overview}
          </ThemedText>
        ) : null}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={item.notes ? 'Edit note' : 'Add a note'}
          onPress={() => {
            setNote(item.notes ?? '');
            setEditingNote(true);
          }}
          style={[styles.marginalia, { backgroundColor: theme.backgroundElement, borderLeftColor: theme.accent + '66' }]}>
          <ThemedText type="caption" themeColor="textSecondary">
            MARGINALIA
          </ThemedText>
          <ThemedText type="serif" themeColor={item.notes ? 'text' : 'textSecondary'} style={styles.note}>
            {item.notes || 'Tap to add a note.'}
          </ThemedText>
        </Pressable>

        {item.kind === 'book' ? <BookProgress key={`${item.progress}:${item.total}`} item={item} /> : null}
        {item.kind === 'series' ? <EpisodeTracker item={item} /> : null}

        {added || (finished && isDone) ? (
          <View style={[styles.dates, { borderTopColor: theme.border }]}>
            {added ? <DateCell label="Added" value={added} /> : null}
            {finished && isDone ? <DateCell label={labels.done} value={finished} /> : null}
          </View>
        ) : null}
      </View>

      <Sheet visible={editingNote} onClose={() => setEditingNote(false)} title="Note">
        <Field placeholder="What stayed with you?" value={note} onChangeText={setNote} multiline autoFocus style={styles.noteField} />
        <Button
          label="Save"
          onPress={() => {
            patchShelfItem(item.id, { notes: note.trim() || undefined });
            setEditingNote(false);
          }}
        />
      </Sheet>
    </ScrollView>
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

function Bar({ done, total }: { done: number; total: number }) {
  const theme = useTheme();
  const pct = total > 0 ? Math.min(100, (done / total) * 100) : 0;
  return (
    <View style={[styles.track, { backgroundColor: theme.backgroundSelected }]}>
      <View style={{ height: 4, width: `${pct}%`, backgroundColor: done >= total && total > 0 ? theme.accent : '#7C9A6B' }} />
    </View>
  );
}

/** Page-based reading progress (web `BookProgress`, page mode). */
function BookProgress({ item }: { item: ShelfItem }) {
  const theme = useTheme();
  const { setBookProgress } = useStore.getState();
  const [page, setPage] = useState(String(item.progress ?? ''));
  const [total, setTotal] = useState(item.total ? String(item.total) : '');
  const [error, setError] = useState('');
  const current = item.progress ?? 0;
  const pct = item.total ? Math.round((current / item.total) * 100) : 0;

  const save = () => {
    const p = parseInt(page, 10);
    const t = parseInt(total, 10);
    if (!(t > 0)) return setError('Enter how many pages the book has.');
    if (!Number.isFinite(p) || p < 0) return setError("Enter the page you're on.");
    if (p > t) return setError(`The book only has ${t} pages.`);
    setError('');
    setBookProgress(item.id, p, t);
  };

  return (
    <View style={[styles.card, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
      <View style={styles.cardHead}>
        <ThemedText type="caption" themeColor="textSecondary">
          READING PROGRESS
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {item.total ? `${current} of ${item.total} · ${pct}%` : `Page ${current}`}
        </ThemedText>
      </View>
      {item.total ? <Bar done={current} total={item.total} /> : null}
      <View style={styles.stepper}>
        {[-10, -1, 1, 10].map((d) => (
          <Button key={d} kind="plain" label={d > 0 ? `+${d}` : `${d}`} onPress={() => setBookProgress(item.id, current + d)} style={styles.flex} />
        ))}
      </View>
      <View style={styles.pageRow}>
        <Field placeholder="Page" keyboardType="number-pad" value={page} onChangeText={setPage} style={styles.flex} accessibilityLabel="Current page" />
        <ThemedText themeColor="textSecondary">of</ThemedText>
        <Field placeholder="Pages" keyboardType="number-pad" value={total} onChangeText={setTotal} style={styles.flex} accessibilityLabel="Page count" />
        <Button label="Save" onPress={save} />
      </View>
      {error ? (
        <ThemedText type="small" style={{ color: '#C0392B' }}>
          {error}
        </ThemedText>
      ) : null}
    </View>
  );
}

/** Seasons → episodes checklist (web `EpisodeTracker`). */
function EpisodeTracker({ item }: { item: ShelfItem }) {
  const theme = useTheme();
  const { toggleEpisode, setEpisodesWatched, patchShelfItem } = useStore.getState();
  const [open, setOpen] = useState<number | null>(() => {
    const s = (item.seasons ?? []).find((x) => Array.from({ length: x.episodes }, (_, n) => item.watched?.includes(episodeKey(x.number, n + 1))).some((w) => !w));
    return s?.number ?? null;
  });
  const [count, setCount] = useState('');
  const seasons = item.seasons ?? [];
  const watched = new Set(item.watched ?? []);
  const total = totalEpisodes(seasons);
  const last = lastEpisode(item);

  const addSeason = () => {
    const n = parseInt(count, 10);
    if (!(n > 0)) return;
    const number = (seasons.at(-1)?.number ?? 0) + 1;
    const status = seriesStatus(watched.size, total + n, item.status);
    patchShelfItem(item.id, {
      seasons: [...seasons, { number, episodes: n }],
      total: total + n,
      status,
      completedAt: status === 'done' ? item.completedAt : undefined,
    });
    setCount('');
    setOpen(number);
  };

  return (
    <View style={[styles.card, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
      <View style={styles.cardHead}>
        <ThemedText type="caption" themeColor="textSecondary">
          EPISODES
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {watched.size}
          {total ? ` / ${total}` : ''} watched{last ? ` · Last ${last}` : ''}
        </ThemedText>
      </View>
      {seasons.map((s) => {
        const eps = Array.from({ length: s.episodes }, (_, n) => n + 1);
        const done = eps.filter((e) => watched.has(episodeKey(s.number, e))).length;
        const expanded = open === s.number;
        return (
          <View key={s.number} style={[styles.season, { borderTopColor: theme.border }]}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded }}
              onPress={() => setOpen(expanded ? null : s.number)}
              style={styles.seasonHead}>
              <Ionicons name={expanded ? 'chevron-down' : 'chevron-forward'} size={16} color={theme.textSecondary} />
              <View style={styles.flex}>
                <View style={styles.cardHead}>
                  <ThemedText type="smallBold">Season {s.number}</ThemedText>
                  <ThemedText type="caption" themeColor="textSecondary">
                    {done} / {s.episodes}
                  </ThemedText>
                </View>
                <Bar done={done} total={s.episodes} />
              </View>
            </Pressable>
            {expanded ? (
              <View style={styles.episodes}>
                <Pressable accessibilityRole="button" onPress={() => setEpisodesWatched(item.id, done < s.episodes, s.number)}>
                  <ThemedText type="small" themeColor="textSecondary" style={styles.seasonAll}>
                    {done >= s.episodes ? 'Clear whole season' : 'Mark whole season watched'}
                  </ThemedText>
                </Pressable>
                <View style={styles.wrap}>
                  {eps.map((e) => {
                    const on = watched.has(episodeKey(s.number, e));
                    return (
                      <Pressable
                        key={e}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: on }}
                        accessibilityLabel={`Season ${s.number} episode ${e}`}
                        onPress={() => toggleEpisode(item.id, s.number, e)}
                        style={[
                          styles.ep,
                          { borderColor: on ? theme.accent : theme.border, backgroundColor: on ? theme.accent : theme.background },
                        ]}>
                        <ThemedText type="small" style={{ color: on ? '#fff' : theme.text }}>
                          {e}
                        </ThemedText>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ) : null}
          </View>
        );
      })}
      <View style={styles.pageRow}>
        <Field
          placeholder={seasons.length ? `Episodes in season ${(seasons.at(-1)?.number ?? 0) + 1}` : 'Episodes in season 1'}
          keyboardType="number-pad"
          value={count}
          onChangeText={setCount}
          style={styles.flex}
        />
        <IconButton name="add-circle-outline" label="Add season" onPress={addSeason} />
      </View>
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
  marginalia: { borderLeftWidth: 2, borderRadius: 4, padding: Spacing.three, gap: Spacing.one },
  note: { fontWeight: '400', fontStyle: 'italic' },
  card: { borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, padding: Spacing.three, gap: Spacing.three },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.two },
  track: { height: 4, borderRadius: 2, overflow: 'hidden' },
  stepper: { flexDirection: 'row', gap: Spacing.two },
  pageRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  season: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: Spacing.two },
  seasonHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingVertical: Spacing.one },
  seasonAll: { paddingVertical: Spacing.two, fontWeight: '600' },
  episodes: { paddingLeft: Spacing.four, paddingBottom: Spacing.two },
  ep: { width: 40, height: 40, borderRadius: 8, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
  noteField: { minHeight: 96, textAlignVertical: 'top' },
  dates: { flexDirection: 'row', gap: Spacing.five, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: Spacing.three },
});
