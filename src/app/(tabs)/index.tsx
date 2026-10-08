import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, FlatList, View } from 'react-native';

import { ArticleRow } from '@/components/article-row';
import { Chip, ChipRow, Empty, Field, IconButton, Notice, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useFolders, useItems, usePendingWrites } from '@/hooks/use-library';
import { removeItems, setArchived, setFavorited } from '@/lib/library-actions';

type View_ = 'inbox' | 'archive' | 'favorites';

const FILTERS: { key: View_; label: string }[] = [
  { key: 'inbox', label: 'Inbox' },
  { key: 'archive', label: 'Archive' },
  { key: 'favorites', label: 'Favorites' },
];

export default function LibraryScreen() {
  const [view, setView] = useState<View_>('inbox');
  const [folderId, setFolderId] = useState<string | null>(null);
  const [tag, setTag] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const selecting = selected.length > 0;

  const { data: items, error } = useItems({ view, folderId, tag: tag ?? undefined, query });
  const { data: everything } = useItems({ view: 'inbox' });
  const { data: archived } = useItems({ view: 'archive' });
  const { data: folders } = useFolders();
  const { data: pending } = usePendingWrites();

  const tags = useMemo(
    () => [...new Set([...(everything ?? []), ...(archived ?? [])].flatMap((a) => a.tags))].sort((a, b) => a.localeCompare(b)),
    [everything, archived],
  );

  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const done = () => setSelected([]);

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
      <View style={{ paddingHorizontal: Spacing.three }}>
        <Field placeholder="Search saved articles" value={query} onChangeText={setQuery} clearButtonMode="while-editing" />
      </View>
      <ChipRow>
        {FILTERS.map((f) => (
          <Chip key={f.key} label={f.label} selected={view === f.key} onPress={() => setView(f.key)} />
        ))}
        {(folders ?? []).map((f) => (
          <Chip key={f.id} label={f.name} selected={folderId === f.id} onPress={() => setFolderId(folderId === f.id ? null : f.id)} />
        ))}
        {tags.map((t) => (
          <Chip key={t} label={`#${t}`} selected={tag === t} onPress={() => setTag(tag === t ? null : t)} />
        ))}
      </ChipRow>
      {pending ? (
        <View style={{ paddingHorizontal: Spacing.three, paddingBottom: Spacing.one }}>
          <Notice icon="cloud-upload-outline" text={`${pending} change${pending === 1 ? '' : 's'} waiting to sync`} />
        </View>
      ) : null}
      <FlatList
        data={items ?? []}
        keyExtractor={(a) => a.id}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={items?.length ? undefined : { flex: 1 }}
        ListEmptyComponent={
          items === undefined ? (
            <Empty icon="hourglass-outline" title={error ? 'Could not load your library' : 'Loading…'} hint={error?.message} />
          ) : (
            <Empty
              icon="library-outline"
              title={query || tag || folderId ? 'No matches' : 'Nothing here yet'}
              hint={query || tag || folderId ? 'Try a different search or filter.' : 'Tap + to save a link. It will be readable offline.'}
            />
          )
        }
        renderItem={({ item }) => (
          <ArticleRow
            article={item}
            selecting={selecting}
            selected={selected.includes(item.id)}
            onPress={() => (selecting ? toggle(item.id) : router.push(`/article/${item.id}`))}
            onLongPress={() => toggle(item.id)}
          />
        )}
      />
    </Screen>
  );
}
