import { router, type Href } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';

import { Cover } from '@/components/cover';
import { ThemedText } from '@/components/themed-text';
import { Button, Chip, ChipRow, Empty, Field, IconButton, Screen, Sheet } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useShelfActions } from '@/hooks/use-shelf-actions';
import { useTheme } from '@/hooks/use-theme';
import { SHELF_SEGMENTS, hasDetail, lastEpisode, statusText } from '@/lib/shelves';
import { useStore } from '@/lib/store';
import type { ShelfItem, ShelfKind } from '@/lib/types';

const KINDS: { key: ShelfKind; label: string }[] = [
  { key: 'movie', label: 'Movies' },
  { key: 'series', label: 'Series' },
  { key: 'book', label: 'Books' },
  { key: 'wishlist', label: 'Wishlist' },
];

export default function ShelvesScreen() {
  const shelves = useStore((s) => s.shelves);
  const { addShelfItem } = useStore.getState();
  const [kind, setKind] = useState<ShelfKind>('book');
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState('');
  const [creator, setCreator] = useState('');
  const [year, setYear] = useState('');
  const [total, setTotal] = useState('');

  const data = useMemo(() => shelves.filter((i) => i.kind === kind), [shelves, kind]);
  const tracked = kind === 'series' || kind === 'book';

  const add = () => {
    const n = parseInt(total, 10);
    const y = parseInt(year, 10);
    const count = Number.isFinite(n) && n > 0 ? n : undefined;
    addShelfItem({
      kind,
      title: title.trim(),
      creator: creator.trim() || undefined,
      year: Number.isFinite(y) ? y : undefined,
      status: 'planned',
      ...(tracked ? { progress: 0, total: count, watched: [] } : {}),
      ...(kind === 'series' && count ? { seasons: [{ number: 1, episodes: count }] } : {}),
    });
    setTitle('');
    setCreator('');
    setYear('');
    setTotal('');
    setAdding(false);
  };

  return (
    <Screen title="Shelves" right={<IconButton name="add-circle-outline" label="Add item" onPress={() => setAdding(true)} />}>
      <ChipRow>
        {KINDS.map((k) => (
          <Chip key={k.key} label={k.label} selected={kind === k.key} onPress={() => setKind(k.key)} />
        ))}
      </ChipRow>
      <FlatList
        data={data}
        keyExtractor={(i) => i.id}
        contentContainerStyle={data.length ? undefined : { flex: 1 }}
        ListEmptyComponent={<Empty icon="albums-outline" title="Empty shelf" hint="Tap + to add something." />}
        renderItem={({ item }) => <Row item={item} />}
      />
      <Sheet visible={adding} onClose={() => setAdding(false)} title={`Add to ${KINDS.find((k) => k.key === kind)?.label}`}>
        <Field placeholder="Title" value={title} onChangeText={setTitle} autoCapitalize="words" />
        <Field placeholder={kind === 'book' ? 'Author' : kind === 'wishlist' ? 'Maker / shop' : 'Director / creator'} value={creator} onChangeText={setCreator} autoCapitalize="words" />
        {kind !== 'wishlist' ? <Field placeholder="Year" keyboardType="number-pad" value={year} onChangeText={setYear} /> : null}
        {tracked ? <Field placeholder={kind === 'book' ? 'Total pages' : 'Episodes in season 1'} keyboardType="number-pad" value={total} onChangeText={setTotal} /> : null}
        <Button label="Add" disabled={!title.trim()} onPress={add} />
      </Sheet>
    </Screen>
  );
}

function Row({ item }: { item: ShelfItem }) {
  const theme = useTheme();
  const { setDone, remove } = useShelfActions(item);
  const detail = hasDetail(item.kind);
  const done = item.status === 'done';
  const sub = [item.creator, item.year].filter(Boolean).join(' · ');
  const progress =
    item.kind === 'series' && item.total
      ? `${item.progress ?? 0} / ${item.total} ep${lastEpisode(item) ? ` · ${lastEpisode(item)}` : ''}`
      : item.kind === 'book' && item.total
        ? `p. ${item.progress ?? 0} / ${item.total}`
        : null;

  return (
    <View style={[styles.row, { borderBottomColor: theme.border }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityHint={detail ? 'Opens details. Long press to remove.' : 'Long press to remove'}
        onPress={detail ? () => router.push(`/shelves/${SHELF_SEGMENTS[item.kind]}/${item.id}` as Href) : undefined}
        onLongPress={() => remove()}
        style={({ pressed }) => [styles.main, { opacity: pressed && detail ? 0.6 : 1 }]}>
        <Cover item={item} width={44} dimmed={item.status === 'abandoned'} />
        <View style={styles.flex}>
          <ThemedText type="serif" numberOfLines={2}>
            {item.title}
          </ThemedText>
          {sub ? (
            <ThemedText type="caption" themeColor="textSecondary">
              {sub}
            </ThemedText>
          ) : null}
          {item.total ? (
            <View style={[styles.track, { backgroundColor: theme.backgroundSelected }]}>
              <View style={{ height: 3, width: `${Math.min(100, ((item.progress ?? 0) / item.total) * 100)}%`, backgroundColor: done ? theme.accent : '#7C9A6B' }} />
            </View>
          ) : null}
          {progress ? (
            <ThemedText type="caption" themeColor="textSecondary">
              {progress}
            </ThemedText>
          ) : null}
        </View>
      </Pressable>
      <Chip label={statusText(item.kind, item.status)} selected={done} onPress={() => setDone(!done)} />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: Spacing.one },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, paddingHorizontal: Spacing.three, paddingVertical: Spacing.three, borderBottomWidth: StyleSheet.hairlineWidth },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  track: { height: 3, borderRadius: 2, overflow: 'hidden', marginTop: Spacing.one },
});
