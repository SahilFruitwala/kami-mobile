import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Chip, ChipRow } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useFolders } from '@/hooks/use-library';
import { useCreateLink, useHabitLinks, useRemoveLink, useSetLinkMode } from '@/hooks/use-reading-links';
import { useShelfItems } from '@/hooks/use-shelves';
import type { LinkMode, ReadingLink } from '@/lib/api/reading-links';

const MODES: [LinkMode, string][] = [
  ['ask', 'Ask me'],
  ['auto', 'Tick automatically'],
  ['off', 'Do nothing'],
];

/**
 * Books and saved-posts folders that can tick this habit. Optional; changes apply at once.
 * Finished books keep their link (and the days it counted) but step out of the way.
 */
export function HabitReadingLinks({ habitId }: { habitId: string }) {
  const links = useHabitLinks(habitId);
  const reading = useShelfItems('book', 'in_progress', '');
  const folders = useFolders().data;
  const create = useCreateLink();
  const setMode = useSetLinkMode();
  const remove = useRemoveLink();

  const all = links.data ?? [];
  const current = all.filter((l) => l.sourceStatus !== 'done');
  const finished = all.filter((l) => l.sourceStatus === 'done').length;
  const linked = new Set(all.map((l) => l.sourceId));
  const books = (reading.data?.pages.flat() ?? []).filter((b) => !linked.has(b.id));
  const free = (folders ?? []).filter((f) => !linked.has(f.id));

  return (
    <View style={styles.stack}>
      <ThemedText type="smallBold">Reading that counts</ThemedText>
      {current.map((l) => (
        <LinkRow key={l.id} link={l} onMode={(mode) => setMode.mutate({ id: l.id, mode })} onRemove={() => remove.mutate(l.id)} />
      ))}
      {books.length ? (
        <>
          <ThemedText type="caption" themeColor="textSecondary">
            Add a book you&apos;re reading
          </ThemedText>
          <ChipRow>
            {books.map((b) => (
              <Chip key={b.id} label={b.title} onPress={() => create.mutate({ sourceType: 'book', sourceId: b.id, targetType: 'habit', targetId: habitId })} />
            ))}
          </ChipRow>
        </>
      ) : !all.length ? (
        <ThemedText type="caption" themeColor="textSecondary">
          Mark a book as reading on your Books shelf, then link it here.
        </ThemedText>
      ) : null}
      {free.length ? (
        <>
          <ThemedText type="caption" themeColor="textSecondary">
            Add a saved-posts folder
          </ThemedText>
          <ChipRow>
            {free.map((f) => (
              <Chip key={f.id} label={f.name} onPress={() => create.mutate({ sourceType: 'folder', sourceId: f.id, targetType: 'habit', targetId: habitId, mode: 'auto' })} />
            ))}
          </ChipRow>
        </>
      ) : null}
      {finished ? (
        <ThemedText type="caption" themeColor="textSecondary">
          {finished} finished {finished === 1 ? 'book keeps' : 'books keep'} the days already counted.
        </ThemedText>
      ) : null}
      <ThemedText type="caption" themeColor="textSecondary">
        Optional. When you update a linked book, or archive an article in a linked folder, this habit can be ticked for you.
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
        {link.sourceTitle ?? (folder ? 'A folder' : 'A book')}
      </ThemedText>
      <ChipRow>
        {MODES.filter(([m]) => !folder || m !== 'ask').map(([m, label]) => (
          <Chip key={m} label={label} selected={link.mode === m} onPress={() => onMode(m)} />
        ))}
      </ChipRow>
      <Button label="Unlink" kind="plain" onPress={onRemove} />
    </View>
  );
}

const styles = StyleSheet.create({ stack: { gap: Spacing.two } });
