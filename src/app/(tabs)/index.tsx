import Ionicons from '@expo/vector-icons/Ionicons';
import * as Clipboard from 'expo-clipboard';
import { useNetworkState } from 'expo-network';
import { router } from 'expo-router';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LegendList, type LegendListRef } from '@legendapp/list/react-native';
import { Alert, AppState, Platform, Pressable, RefreshControl, StyleSheet, View } from 'react-native';

import { ArticleRow } from '@/components/article-row';
import { AddToCollectionSheet } from '@/components/collections/collection-picker';
import { LibraryHeader } from '@/components/home/library-header';
import { ActiveFilters, SortButton } from '@/components/library/sort-and-filters';
import { toastSaved } from '@/components/save-flow';
import { ArticleRowSkeleton } from '@/components/skeleton';
import { SwipeRow } from '@/components/swipe-row';
import { ThemedText } from '@/components/themed-text';
import { Button, Chip, ChipRow, Empty, Field, IconButton, Notice, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useFolders, useItems, usePendingWrites, useTags } from '@/hooks/use-library';
import { useLibraryFilters } from '@/hooks/use-library-filters';
import { useTheme } from '@/hooks/use-theme';
import { describeError } from '@/lib/api/errors';
import { useSyncNow } from '@/lib/auth/session';
import { findItemIdByUrl, type ItemSummary } from '@/lib/db/items';
import { DEFAULT_SORT } from '@/lib/filter-library';
import { removeItems, saveLink, setArchived, setFavorited } from '@/lib/library-actions';
import { findUrl } from '@/lib/links';
import { usePrefs } from '@/lib/prefs';

export default function LibraryScreen() {
  const theme = useTheme();
  const { filters, change, reset } = useLibraryFilters();
  const { view, folder, tag, untagged, favoritesOnly, query, sort } = filters;
  const list = useRef<LegendListRef>(null);
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set());
  const [refreshing, setRefreshing] = useState(false);
  const [collecting, setCollecting] = useState(false);
  const selecting = selected.size > 0;

  const { data: items, error } = useItems(filters);
  const { data: folders } = useFolders();
  const { data: tags } = useTags();
  const { data: pending } = usePendingWrites();
  const network = useNetworkState();
  const offline = network.isConnected === false;
  const syncNow = useSyncNow();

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
  const open = useCallback(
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

  // A new order or filter starts at the top of the list.
  useEffect(() => {
    void list.current?.scrollToOffset({ offset: 0, animated: false });
  }, [view, folder, tag, untagged, favoritesOnly, sort]);

  const filtered = !!(query.trim() || tag || untagged || favoritesOnly || folder !== 'all');

  return (
    <Screen
      title={selecting ? `${selected.size} selected` : 'Library'}
      right={
        selecting ? (
          <>
            <IconButton
              name={view === 'archive' ? 'arrow-undo-outline' : 'archive-outline'}
              label={view === 'archive' ? 'Move to inbox' : 'Archive'}
              onPress={() => {
                void setArchived(selectedIds, view !== 'archive');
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
            <IconButton name="albums-outline" label="Collections" onPress={() => router.push('/collections')} />
            <IconButton name="add-circle-outline" label="Save a link" onPress={() => router.push('/add')} />
          </>
        )
      }>
      <View style={styles.search}>
        <Field
          placeholder="Search titles, authors, notes"
          value={query}
          onChangeText={(text) => change({ query: text })}
          clearButtonMode="while-editing"
          style={styles.flex}
        />
        <SortButton sort={sort} onSort={(next) => change({ sort: next })} />
      </View>
      <ChipRow>
        <Chip label="Inbox" selected={view === 'inbox'} onPress={() => change({ view: 'inbox' })} />
        <Chip label="Archive" selected={view === 'archive'} onPress={() => change({ view: 'archive' })} />
        <Chip label="Favorites" selected={favoritesOnly} onPress={() => change({ favoritesOnly: !favoritesOnly })} />
        <Chip label="Unfiled" selected={folder === 'none'} onPress={() => change({ folder: folder === 'none' ? 'all' : 'none' })} />
        {(folders ?? []).map((f) => (
          <Chip key={f.id} label={f.name} selected={folder === f.id} onPress={() => change({ folder: folder === f.id ? 'all' : f.id })} />
        ))}
        {(tags ?? []).map((t) => {
          const on = tag?.toLowerCase() === t.tag.toLowerCase();
          return <Chip key={t.tag} label={`#${t.tag}`} selected={on} onPress={() => change({ tag: on ? null : t.tag, untagged: false })} />;
        })}
        <Chip label="Unsorted" selected={untagged} onPress={() => change({ untagged: !untagged, tag: null })} />
      </ChipRow>
      <ActiveFilters filters={filters} folders={folders} onReset={reset} />
      {offline ? (
        <View style={styles.notice}>
          <Notice icon="cloud-offline-outline" text="Offline — your saved articles still open. Changes sync when you're back." />
        </View>
      ) : pending ? (
        <View style={styles.notice}>
          <Notice icon="cloud-upload-outline" text={`${pending} change${pending === 1 ? '' : 's'} waiting to sync`} />
        </View>
      ) : null}
      {selecting ? (
        <View style={styles.collect}>
          <Button label="Add to a collection" kind="plain" icon="albums-outline" onPress={() => setCollecting(true)} />
        </View>
      ) : (
        <CopiedLinkBanner />
      )}
      <LegendList
        ref={list}
        data={items ?? []}
        keyExtractor={(a) => a.id}
        estimatedItemSize={96}
        recycleItems
        extraData={selected}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={items?.length ? undefined : styles.grow}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={theme.textSecondary} />}
        ListHeaderComponent={view === 'inbox' && sort === DEFAULT_SORT && !filtered ? <LibraryHeader /> : null}
        ListEmptyComponent={
          items === undefined ? (
            error ? (
              <Empty icon="alert-circle-outline" title="Could not load your library" hint={error.message} />
            ) : (
              <ArticleRowSkeleton />
            )
          ) : (
            <Empty
              icon="library-outline"
              title={filtered ? 'No matches' : view === 'inbox' ? 'Nothing here yet' : 'Nothing archived'}
              hint={filtered ? 'Try a different search or filter.' : 'Tap + or share a link to KAMI. Everything you save is readable offline.'}
            />
          )
        }
        renderItem={({ item }) => <Row item={item} selecting={selecting} selected={selected.has(item.id)} onOpen={open} onToggle={toggle} />}
      />
      <AddToCollectionSheet visible={collecting} articleIds={selectedIds} onClose={() => setCollecting(false)} onAdded={done} />
    </Screen>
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
        color: theme.accent,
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
  search: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingHorizontal: Spacing.three },
  collect: { paddingHorizontal: Spacing.three, paddingBottom: Spacing.two },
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
