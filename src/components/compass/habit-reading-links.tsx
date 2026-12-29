import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Chip, ChipRow } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useFolders } from '@/hooks/use-library';
import { useCreateLink, useHabitLinks, useRemoveLink, useSetLinkMode } from '@/hooks/use-reading-links';
import { useShelfItems } from '@/hooks/use-shelves';
import { describeError } from '@/lib/api/errors';
import type { LinkMode, LinkSourceType, ReadingLink } from '@/lib/api/reading-links';

const MODES: [LinkMode, string][] = [
  ['ask', 'Ask me'],
  ['auto', 'Tick automatically'],
  ['off', 'Do nothing'],
];

const KINDS: Record<LinkSourceType, string> = { book: 'A book', tv: 'A series', movie: 'A movie', folder: 'A folder' };

/**
 * Books, series, movies and saved-post folders that can tick this habit. Optional; changes apply at
 * once. Finished things keep their link (and the days it counted) but step out of the way.
 */
export function HabitReadingLinks({ habitId }: { habitId: string }) {
  const links = useHabitLinks(habitId);
  const books = useShelfItems('book', 'in_progress', '');
  const shows = useShelfItems('tv', 'in_progress', '');
  const movies = useShelfItems('movie', 'to_try', '');
  const folders = useFolders().data;
  const create = useCreateLink();
  const setMode = useSetLinkMode();
  const remove = useRemoveLink();
  const [showFinished, setShowFinished] = useState(false);

  const all = links.data ?? [];
  const current = all.filter((l) => l.sourceStatus !== 'done');
  const finished = all.filter((l) => l.sourceStatus === 'done');
  const linked = new Set(all.map((l) => l.sourceId));

  const shelf = (type: LinkSourceType, label: string, query: typeof books) => ({
    type,
    label,
    items: (query.data?.pages.flat() ?? []).map((x) => ({ id: x.id, title: x.title })),
    more: query.hasNextPage ? () => void query.fetchNextPage() : null,
  });
  const groups = [
    shelf('book', "Books you're reading", books),
    shelf('tv', "Series you're watching", shows),
    shelf('movie', 'Movies to watch', movies),
    { type: 'folder' as const, label: 'Saved-post folders', items: (folders ?? []).map((f) => ({ id: f.id, title: f.name })), more: null },
  ]
    .map((g) => ({ ...g, items: g.items.filter((x) => !linked.has(x.id)) }))
    .filter((g) => g.items.length > 0 || g.more);

  const add = (sourceType: LinkSourceType, sourceId: string) => {
    if (create.isPending) return;
    // A folder has nowhere to ask, so it ticks automatically.
    create.mutate({ sourceType, sourceId, targetType: 'habit', targetId: habitId, ...(sourceType === 'folder' ? { mode: 'auto' as const } : {}) });
  };

  const rows = (list: ReadingLink[]) =>
    list.map((l) => <LinkRow key={l.id} link={l} onMode={(mode) => setMode.mutate({ id: l.id, mode })} onRemove={() => remove.mutate(l.id)} />);

  return (
    <View style={styles.stack}>
      <ThemedText type="smallBold">Reading and watching that counts</ThemedText>
      {rows(current)}
      {/* Linking again resets a link's mode, so nothing is offered until the current links are known. */}
      {links.data ? (
        groups.length ? (
          groups.map((g) => (
            <View key={g.type}>
              <ThemedText type="caption" themeColor="textSecondary">
                {g.label}
              </ThemedText>
              <ChipRow flush>
                {g.items.map((x) => (
                  <Chip key={x.id} label={x.title} onPress={() => add(g.type, x.id)} />
                ))}
                {g.more ? <Chip label="More…" onPress={g.more} /> : null}
              </ChipRow>
            </View>
          ))
        ) : !all.length ? (
          <ThemedText type="caption" themeColor="textSecondary">
            Start a book or a series on your shelves, then link it here.
          </ThemedText>
        ) : null
      ) : links.error ? (
        <>
          <ThemedText type="caption" themeColor="textSecondary">
            {describeError(links.error)}
          </ThemedText>
          <Button kind="plain" label="Try again" onPress={() => void links.refetch()} />
        </>
      ) : (
        <ThemedText type="caption" themeColor="textSecondary">
          Loading…
        </ThemedText>
      )}
      {finished.length ? (
        <Button
          kind="plain"
          icon={showFinished ? 'chevron-down' : 'chevron-forward'}
          label={`Finished (${finished.length})`}
          onPress={() => setShowFinished((v) => !v)}
        />
      ) : null}
      {showFinished ? rows(finished) : null}
      <ThemedText type="caption" themeColor="textSecondary">
        Optional. When you update a linked book, tick an episode, watch a movie or archive an article in a linked folder, this habit can be ticked for you.
        Days already counted stay if you unlink.
      </ThemedText>
    </View>
  );
}

function LinkRow({ link, onMode, onRemove }: { link: ReadingLink; onMode: (m: LinkMode) => void; onRemove: () => void }) {
  const folder = link.sourceType === 'folder';
  return (
    <View style={styles.stack}>
      <ThemedText>
        {folder ? 'Folder: ' : ''}
        {link.sourceTitle ?? KINDS[link.sourceType]}
      </ThemedText>
      <ChipRow flush>
        {MODES.filter(([m]) => !folder || m !== 'ask').map(([m, label]) => (
          <Chip key={m} label={label} selected={link.mode === m} onPress={() => onMode(m)} />
        ))}
      </ChipRow>
      <Button label="Unlink" kind="plain" onPress={onRemove} />
    </View>
  );
}

const styles = StyleSheet.create({ stack: { gap: Spacing.two } });
