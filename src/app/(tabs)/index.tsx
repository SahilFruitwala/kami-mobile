import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { useNetworkState } from 'expo-network';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert, AppState, FlatList, Platform, Pressable, RefreshControl, StyleSheet, View } from 'react-native';

import { ArticleRow } from '@/components/article-row';
import { toastSaved } from '@/components/save-flow';
import { ArticleRowSkeleton } from '@/components/skeleton';
import { LibraryShelf } from '@/components/shelf/library-shelf';
import { Segmented, VIEW_OPTIONS } from '@/components/shelf/segmented';
import { SwipeRow } from '@/components/swipe-row';
import { ThemedText } from '@/components/themed-text';
import { Chip, ChipRow, Empty, Field, IconButton, Notice, Screen } from '@/components/ui';
import { familyFor } from '@/constants/shelf';
import { Spacing } from '@/constants/theme';
import { useFolders, useItems, usePendingWrites, useTags } from '@/hooks/use-library';
import { useTheme } from '@/hooks/use-theme';
import { useSyncNow } from '@/lib/auth/session';
import { findItemIdByUrl, type ItemSummary } from '@/lib/db/items';
import { removeItems, saveLink, setArchived, setFavorited } from '@/lib/library-actions';
import { findUrl } from '@/lib/links';
import { usePrefs } from '@/lib/prefs';
import { describeError } from '@/lib/api/errors';

type View_ = 'inbox' | 'archive' | 'favorites';

const FILTERS: { key: View_; label: string }[] = [
  { key: 'inbox', label: 'Inbox' },
  { key: 'archive', label: 'Archive' },
  { key: 'favorites', label: 'Favorites' },
];

export default function LibraryScreen() {
  const theme = useTheme();
  const params = useLocalSearchParams<{ folder?: string; tag?: string }>();
  const [view, setView] = useState<View_>('inbox');
  const [folderId, setFolderId] = useState<string | null>(null);
  const [tag, setTag] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const layout = usePrefs((s) => s.prefs.libraryView);
  const setPrefs = usePrefs((s) => s.setPrefs);
  const shelf = layout === 'shelf';
  const selecting = !shelf && selected.length > 0;

  // Opened from Folders & tags with a filter.
  const [applied, setApplied] = useState<string | null>(null);
  const incoming = `${params.folder ?? ''}|${params.tag ?? ''}`;
  if (incoming !== '|' && incoming !== applied) {
    setApplied(incoming);
    setView('inbox');
    setFolderId(params.folder ?? null);
    setTag(params.tag ?? null);
  }

  const { data: items, error } = useItems({ view, folderId, tag: tag ?? undefined, query });
  const { data: folders } = useFolders();
  const { data: tags } = useTags();
  const { data: pending } = usePendingWrites();
  const network = useNetworkState();
  const offline = network.isConnected === false;
  const syncNow = useSyncNow();

  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const done = () => setSelected([]);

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
    Alert.alert('Delete articles?', `${selected.length} selected. This also removes their highlights.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          void removeItems(selected);
          done();
        },
      },
    ]);

  const filtered = !!(query || tag || folderId);
  const emptyState = items === undefined ? (
      error ? (
        <Empty icon="alert-circle-outline" title="Could not load your library" hint={error.message} />
      ) : (
        <ArticleRowSkeleton />
      )
    ) : (
      <Empty
        icon="library-outline"
        title={filtered ? 'No matches' : view === 'inbox' ? 'Nothing here yet' : view === 'archive' ? 'Nothing archived' : 'No favorites yet'}
        hint={filtered ? 'Try a different search or filter.' : 'Tap + or share a link to KAMI. Everything you save is readable offline.'}
      />
    );

  return (
    <Screen
      title={selecting ? `${selected.length} selected` : 'Library'}
      right={
        selecting ? (
          <>
            <IconButton
              name={view === 'archive' ? 'arrow-undo-outline' : 'archive-outline'}
              label={view === 'archive' ? 'Move to inbox' : 'Archive'}
              onPress={() => {
                void setArchived(selected, view !== 'archive');
                done();
              }}
            />
            <IconButton
              name="heart-outline"
              label="Favorite"
              onPress={() => {
                void setFavorited(selected, true);
                done();
              }}
            />
            <IconButton name="trash-outline" label="Delete" onPress={remove} />
            <IconButton name="close" label="Cancel selection" onPress={done} />
          </>
        ) : (
          <IconButton name="add-circle-outline" label="Save a link" onPress={() => router.push('/add')} />
        )
      }>
      <View style={[styles.pad, styles.controls]}>
        <Segmented
          options={VIEW_OPTIONS}
          value={layout}
          onChange={(v) => {
            done();
            setPrefs({ libraryView: v });
          }}
        />
        <Field placeholder="Search saved articles" value={query} onChangeText={setQuery} clearButtonMode="while-editing" />
      </View>
      <ChipRow>
        {FILTERS.map((f) => (
          <Chip key={f.key} label={f.label} selected={view === f.key} onPress={() => setView(f.key)} />
        ))}
        {(folders ?? []).map((f) => (
          <Chip key={f.id} label={f.name} selected={folderId === f.id} onPress={() => setFolderId(folderId === f.id ? null : f.id)} />
        ))}
        {(tags ?? []).map((t) => (
          <Chip
            key={t.tag}
            label={`#${t.tag}`}
            tint={shelf ? familyFor(t.tag).dark : undefined}
            selected={tag?.toLowerCase() === t.tag.toLowerCase()}
            onPress={() => setTag(tag === t.tag ? null : t.tag)}
          />
        ))}
      </ChipRow>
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
      {shelf ? (
        <LibraryShelf
          items={items ?? []}
          tag={tag}
          animKey={`${view}|${folderId}|${tag}`}
          header={<Stats items={items} />}
          empty={emptyState}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={theme.textSecondary} />}
        />
      ) : (
        <FlatList
          data={items ?? []}
          keyExtractor={(a) => a.id}
          contentInsetAdjustmentBehavior="automatic"
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={items?.length ? undefined : styles.grow}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={theme.textSecondary} />}
          ListEmptyComponent={emptyState}
          renderItem={({ item }) => (
            <Row
              item={item}
              selecting={selecting}
              selected={selected.includes(item.id)}
              onPress={() => (selecting ? toggle(item.id) : router.push({ pathname: '/article/[id]', params: { id: item.id } }))}
              onLongPress={() => toggle(item.id)}
            />
          )}
        />
      )}
    </Screen>
  );
}

function Row({ item, selecting, selected, onPress, onLongPress }: { item: ItemSummary; selecting: boolean; selected: boolean; onPress: () => void; onLongPress: () => void }) {
  const theme = useTheme();
  const swiped = useRef(0);
  const unlessSwiped = (fn: () => void) => () => {
    if (Date.now() - swiped.current > 500) fn();
  };
  return (
    <SwipeRow
      enabled={!selecting}
      onSwipeStart={() => (swiped.current = Date.now())}
      left={{
        icon: item.favorited ? 'heart-dislike-outline' : 'heart',
        label: item.favorited ? 'Unfavorite' : 'Favorite',
        color: theme.accent,
        onAction: () => void setFavorited([item.id], !item.favorited),
      }}
      right={{
        icon: item.archived ? 'arrow-undo-outline' : 'archive-outline',
        label: item.archived ? 'Inbox' : 'Archive',
        color: '#6E7D6A',
        onAction: () => void setArchived([item.id], !item.archived),
      }}>
      <View style={{ backgroundColor: theme.background }}>
        <ArticleRow article={item} selecting={selecting} selected={selected} onPress={unlessSwiped(onPress)} onLongPress={unlessSwiped(onLongPress)} />
      </View>
    </SwipeRow>
  );
}

/** "101 articles · 10 tags · 35 h of reading · 7 favorites" — numbers in ink, labels muted. */
function Stats({ items }: { items: ItemSummary[] | undefined }) {
  if (!items?.length) return null;
  const minutes = items.reduce((n, a) => n + Math.max(1, a.readingMinutes), 0);
  const tags = new Set(items.flatMap((a) => a.tags.map((t) => t.toLowerCase()))).size;
  const faves = items.filter((a) => a.favorited).length;
  const parts: [number | string, string][] = [
    [items.length, items.length === 1 ? 'article' : 'articles'],
    [tags, tags === 1 ? 'tag' : 'tags'],
    [minutes >= 120 ? Math.round(minutes / 60) : minutes, minutes >= 120 ? 'h of reading' : 'min of reading'],
    ...(faves ? ([[faves, faves === 1 ? 'favorite' : 'favorites']] as [number, string][]) : []),
  ];
  return (
    <ThemedText type="small" style={styles.stats}>
      {parts.map(([n, label], i) => (
        <ThemedText key={label} type="small" themeColor="textSecondary">
          {i ? '  ·  ' : ''}
          <ThemedText type="smallBold">{n}</ThemedText> {label}
        </ThemedText>
      ))}
    </ThemedText>
  );
}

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

  let host = '';
  if (typeof link === 'string') {
    try {
      host = new URL(link).hostname.replace(/^www\./, '');
    } catch {
      // keep it generic
    }
  }

  return (
    <View style={[styles.banner, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
      <Ionicons name="link-outline" size={18} color={theme.accent} />
      <ThemedText type="small" style={styles.flex} numberOfLines={1}>
        Save the link you copied{host ? ` from ${host}` : ''}?
      </ThemedText>
      <Pressable accessibilityRole="button" onPress={save} disabled={saving} hitSlop={8}>
        <ThemedText type="smallBold" style={{ color: theme.accent }}>
          {saving ? 'Saving…' : 'Save'}
        </ThemedText>
      </Pressable>
      <IconButton name="close" label="Not now" color={theme.textSecondary} onPress={() => setDismissed(true)} />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  grow: { flexGrow: 1 },
  pad: { paddingHorizontal: Spacing.three },
  controls: { gap: Spacing.two },
  stats: { paddingHorizontal: Spacing.three, paddingTop: Spacing.one },
  notice: { paddingHorizontal: Spacing.three, paddingBottom: Spacing.one },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    marginHorizontal: Spacing.three,
    marginBottom: Spacing.two,
    paddingLeft: Spacing.three,
    paddingRight: Spacing.one,
    paddingVertical: Spacing.one,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
