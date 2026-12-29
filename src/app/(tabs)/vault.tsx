import { LegendList, type LegendListRef } from '@legendapp/list/react-native';
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Chip, ChipRow, Empty, Field, IconButton, Screen } from '@/components/ui';
import { EditSheet } from '@/components/vault/edit-sheet';
import { ExportSheet } from '@/components/vault/export-sheet';
import { FilterSheet } from '@/components/vault/filter-sheet';
import { SlipCard } from '@/components/vault/slip-card';
import { HIGHLIGHT_INKS, Spacing } from '@/constants/theme';
import { useAllHighlights } from '@/hooks/use-library';
import { plural , capitalize } from '@/lib/format';
import type { VaultSlip } from '@/lib/db/items';
import { NO_FILTER, countSlips, describeShowing, filterSlips, isFiltered, type VaultFilter, type VaultSort } from '@/lib/vault';

const NONE: VaultSlip[] = [];

export default function VaultScreen() {
  const { data, error } = useAllHighlights();
  const slips = data ?? NONE;
  const [filter, setFilter] = useState(NO_FILTER);
  const [sort, setSort] = useState<VaultSort>('recent');
  const [sheet, setSheet] = useState<'filter' | 'export' | null>(null);
  const [editing, setEditing] = useState<VaultSlip | null>(null);
  const list = useRef<LegendListRef>(null);

  const patch = (change: Partial<VaultFilter>) => setFilter((f) => ({ ...f, ...change }));
  const clear = () => setFilter(NO_FILTER);

  // Typing stays quick in a large vault: the list catches up when there is time.
  const applied = useDeferredValue(filter);
  const shown = useMemo(() => filterSlips(slips, applied, sort), [slips, applied, sort]);
  const counts = useMemo(() => countSlips(slips), [slips]);
  const filtered = isFiltered(filter);

  // A new filter or order starts at the top; an edit or a sync leaves the list where it is.
  useEffect(() => {
    void list.current?.scrollToOffset({ offset: 0, animated: false });
  }, [applied, sort]);

  if (!slips.length) {
    return (
      <Screen title="Vault">
        {data ? (
          <Empty
            icon="bookmarks-outline"
            title="The vault awaits its first slip"
            hint="Open any article and long-press a passage. Inked highlights are pressed here as slips, ready to cite."
          />
        ) : (
          <Empty icon={error ? 'alert-circle-outline' : 'hourglass-outline'} title={error ? 'Could not load highlights' : 'Loading…'} hint={error?.message} />
        )}
      </Screen>
    );
  }

  return (
    <Screen title="Vault" right={shown.length ? <IconButton name="share-outline" label="Export highlights" onPress={() => setSheet('export')} /> : null}>
      <View style={styles.search}>
        <Field
          accessibilityLabel="Filter vault"
          placeholder="Concept, author, or feeling…"
          value={filter.query}
          onChangeText={(query) => patch({ query })}
          clearButtonMode="while-editing"
          returnKeyType="search"
          style={styles.flex}
        />
        <IconButton name="options-outline" label="Sort and filter" active={!!(filter.tag || filter.author) || sort !== 'recent'} onPress={() => setSheet('filter')} />
      </View>
      <ChipRow>
        <Chip label="With notes" selected={filter.notesOnly} onPress={() => patch({ notesOnly: !filter.notesOnly })} />
        {HIGHLIGHT_INKS.map((c) => (
          <Chip key={c} label={capitalize(c)} selected={filter.ink === c} onPress={() => patch({ ink: filter.ink === c ? null : c })} />
        ))}
      </ChipRow>
      {filter.tag || filter.author ? (
        <ChipRow>
          {filter.tag ? <Chip label={`#${filter.tag} ✕`} selected onPress={() => patch({ tag: null })} /> : null}
          {filter.author ? <Chip label={`${filter.author} ✕`} selected onPress={() => patch({ author: null })} /> : null}
        </ChipRow>
      ) : null}
      <View style={styles.status}>
        <ThemedText type="caption" themeColor={filtered ? 'accent' : 'textSecondary'} accessibilityLiveRegion="polite" numberOfLines={3} style={styles.flex}>
          {describeShowing(shown.length, slips.length, applied)}
        </ThemedText>
        {filtered ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Clear all filters" onPress={clear} style={({ pressed }) => [styles.clear, pressed && { opacity: 0.5 }]}>
            <ThemedText type="smallBold" themeColor="accent">
              Clear all
            </ThemedText>
          </Pressable>
        ) : null}
      </View>
      <LegendList
        ref={list}
        data={shown}
        keyExtractor={(s) => `${s.item.id}:${s.highlight.id}`}
        estimatedItemSize={230}
        recycleItems
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={shown.length ? undefined : styles.grow}
        ListHeaderComponent={
          filtered ? null : (
            <View style={styles.counts}>
              <ThemedText type="caption" themeColor="textSecondary">
                {[
                  plural(counts.passages, 'Passage Inked', 'Passages Inked'),
                  plural(counts.articles, 'Article Connected', 'Articles Connected'),
                  plural(counts.notes, 'Note'),
                  plural(counts.tags.length, 'Thematic Tag'),
                ].join(' · ')}
              </ThemedText>
            </View>
          )
        }
        ListEmptyComponent={
          <View style={styles.none}>
            <Empty icon="filter-outline" title="No slips match" hint="Try a different search, or clear the filters." />
            <Button label="Clear Filters" onPress={clear} />
          </View>
        }
        renderItem={({ item }) => <SlipCard slip={item} onEdit={setEditing} />}
      />
      <FilterSheet
        visible={sheet === 'filter'}
        counts={counts}
        shown={shown.length}
        filter={filter}
        sort={sort}
        onFilter={patch}
        onSort={setSort}
        onClose={() => setSheet(null)}
      />
      <ExportSheet visible={sheet === 'export'} slips={shown} filtered={filtered} onClose={() => setSheet(null)} />
      <EditSheet slip={editing} onClose={() => setEditing(null)} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  grow: { flexGrow: 1 },
  search: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingHorizontal: Spacing.three },
  status: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: 44, paddingHorizontal: Spacing.three },
  clear: { minHeight: 44, justifyContent: 'center', paddingLeft: Spacing.two },
  counts: { paddingHorizontal: Spacing.three, paddingBottom: Spacing.three },
  none: { flexGrow: 1, alignItems: 'center', paddingBottom: Spacing.five },
});
