import { useMemo, useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Chip, ChipRow, Empty, Field, IconButton, Screen, Sheet } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useStore } from '@/lib/store';
import type { ShelfItem, ShelfKind, ShelfStatus } from '@/lib/types';

const KINDS: { key: ShelfKind; label: string }[] = [
  { key: 'movie', label: 'Movies' },
  { key: 'series', label: 'Series' },
  { key: 'book', label: 'Books' },
  { key: 'wishlist', label: 'Wishlist' },
];
const NEXT: Record<ShelfStatus, ShelfStatus> = { planned: 'active', active: 'done', done: 'planned' };
const LABEL: Record<ShelfStatus, string> = { planned: 'Planned', active: 'In progress', done: 'Done' };

export default function ShelvesScreen() {
  const theme = useTheme();
  const shelves = useStore((s) => s.shelves);
  const { addShelfItem, patchShelfItem, deleteShelfItem } = useStore.getState();
  const [kind, setKind] = useState<ShelfKind>('book');
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState('');
  const [creator, setCreator] = useState('');
  const [total, setTotal] = useState('');

  const data = useMemo(() => shelves.filter((i) => i.kind === kind), [shelves, kind]);
  const tracked = kind === 'series' || kind === 'book';
  const unit = kind === 'series' ? 'ep' : 'p';

  const bump = (i: ShelfItem, d: number) => {
    const next = Math.max(0, Math.min(i.total ?? Infinity, (i.progress ?? 0) + d));
    patchShelfItem(i.id, {
      progress: next,
      status: i.total && next >= i.total ? 'done' : next > 0 ? 'active' : i.status,
    });
  };

  const add = () => {
    const n = parseInt(total, 10);
    addShelfItem({
      kind,
      title: title.trim(),
      creator: creator.trim() || undefined,
      status: 'planned',
      ...(tracked ? { progress: 0, total: Number.isFinite(n) && n > 0 ? n : undefined } : {}),
    });
    setTitle('');
    setCreator('');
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
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole="button"
            accessibilityHint="Long press to delete"
            onLongPress={() =>
              Alert.alert(item.title, undefined, [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Remove', style: 'destructive', onPress: () => deleteShelfItem(item.id) },
              ])
            }
            style={[styles.row, { borderBottomColor: theme.border }]}>
            <View style={styles.flex}>
              <ThemedText type="serif">{item.title}</ThemedText>
              <ThemedText type="caption" themeColor="textSecondary">
                {[item.creator, item.year].filter(Boolean).join(' · ')}
              </ThemedText>
              {item.total ? (
                <View style={[styles.track, { backgroundColor: theme.backgroundSelected }]}>
                  <View style={{ height: 4, width: `${((item.progress ?? 0) / item.total) * 100}%`, backgroundColor: theme.accent }} />
                </View>
              ) : null}
              {tracked ? (
                <View style={styles.stepper}>
                  <IconButton name="remove-circle-outline" label="Decrease progress" onPress={() => bump(item, kind === 'book' ? -10 : -1)} />
                  <ThemedText type="small">
                    {item.progress ?? 0}
                    {item.total ? ` / ${item.total}` : ''} {unit}
                  </ThemedText>
                  <IconButton name="add-circle-outline" label="Increase progress" onPress={() => bump(item, kind === 'book' ? 10 : 1)} />
                </View>
              ) : null}
            </View>
            <Chip label={LABEL[item.status]} selected={item.status === 'done'} onPress={() => patchShelfItem(item.id, { status: NEXT[item.status] })} />
          </Pressable>
        )}
      />
      <Sheet visible={adding} onClose={() => setAdding(false)} title={`Add to ${KINDS.find((k) => k.key === kind)?.label}`}>
        <Field placeholder="Title" value={title} onChangeText={setTitle} autoCapitalize="words" />
        <Field placeholder={kind === 'book' ? 'Author' : 'Director / creator'} value={creator} onChangeText={setCreator} autoCapitalize="words" />
        {tracked ? <Field placeholder={kind === 'book' ? 'Total pages' : 'Total episodes'} keyboardType="number-pad" value={total} onChangeText={setTotal} /> : null}
        <Button label="Add" disabled={!title.trim()} onPress={add} />
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: Spacing.one },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, padding: Spacing.three, borderBottomWidth: StyleSheet.hairlineWidth },
  track: { height: 4, borderRadius: 2, overflow: 'hidden', marginTop: Spacing.one },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
});
