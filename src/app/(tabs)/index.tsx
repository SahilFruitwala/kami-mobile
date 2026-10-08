import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, FlatList, View } from 'react-native';

import { ArticleRow } from '@/components/article-row';
import { Chip, ChipRow, Empty, Field, IconButton, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useStore, type LibraryFilter } from '@/lib/store';

const FILTERS: { key: LibraryFilter; label: string }[] = [
  { key: 'inbox', label: 'Inbox' },
  { key: 'archive', label: 'Archive' },
  { key: 'favorites', label: 'Favorites' },
];

export default function LibraryScreen() {
  const articles = useStore((s) => s.articles);
  const bulk = useStore((s) => s.bulk);
  const [filter, setFilter] = useState<LibraryFilter>('inbox');
  const [tag, setTag] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const selecting = selected.length > 0;

  const tags = useMemo(() => [...new Set(articles.flatMap((a) => a.tags))].sort(), [articles]);

  const data = useMemo(() => {
    const q = query.trim().toLowerCase();
    return articles
      .filter((a) =>
        filter === 'favorites' ? a.favorite : filter === 'archive' ? a.status === 'archive' : a.status === 'inbox',
      )
      .filter((a) => !tag || a.tags.includes(tag))
      .filter((a) => !q || `${a.title} ${a.site} ${a.tags.join(' ')}`.toLowerCase().includes(q))
      .sort((a, b) => b.savedAt - a.savedAt);
  }, [articles, filter, tag, query]);

  const toggle = (id: string) =>
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  const run = (op: 'archive' | 'unarchive' | 'favorite') => {
    bulk(selected, op);
    setSelected([]);
  };
  const remove = () =>
    Alert.alert('Delete articles?', `${selected.length} selected. This also removes their highlights.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          bulk(selected, 'delete');
          setSelected([]);
        },
      },
    ]);

  return (
    <Screen
      title={selecting ? `${selected.length} selected` : 'Library'}
      right={
        selecting ? (
          <>
            <IconButton name={filter === 'archive' ? 'arrow-undo-outline' : 'archive-outline'} label="Archive" onPress={() => run(filter === 'archive' ? 'unarchive' : 'archive')} />
            <IconButton name="heart-outline" label="Favorite" onPress={() => run('favorite')} />
            <IconButton name="trash-outline" label="Delete" onPress={remove} />
            <IconButton name="close" label="Cancel selection" onPress={() => setSelected([])} />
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
          <Chip key={f.key} label={f.label} selected={filter === f.key} onPress={() => setFilter(f.key)} />
        ))}
        {tags.map((t) => (
          <Chip key={t} label={`#${t}`} selected={tag === t} onPress={() => setTag(tag === t ? null : t)} />
        ))}
      </ChipRow>
      <FlatList
        data={data}
        keyExtractor={(a) => a.id}
        contentContainerStyle={data.length ? undefined : { flex: 1 }}
        ListEmptyComponent={
          <Empty
            icon="library-outline"
            title={query ? 'No matches' : 'Nothing here yet'}
            hint={query ? 'Try a different search.' : 'Tap + to save a link. It will be readable offline.'}
          />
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
