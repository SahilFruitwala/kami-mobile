import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Chip, Sheet } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { plural } from '@/lib/format';
import { VAULT_SORTS, type VaultCounts, type VaultFilter, type VaultSort } from '@/lib/vault';

// As many as the web lists; the rest are one tap away.
const TOP_TAGS = 10;
const TOP_AUTHORS = 6;

type Props = {
  visible: boolean;
  counts: VaultCounts;
  shown: number;
  filter: VaultFilter;
  sort: VaultSort;
  onFilter: (patch: Partial<VaultFilter>) => void;
  onSort: (sort: VaultSort) => void;
  onClose: () => void;
};

/** Sort order, tags and authors. Choices apply at once, to the list behind. */
export function FilterSheet({ visible, counts, shown, filter, sort, onFilter, onSort, onClose }: Props) {
  const theme = useTheme();
  const [allTags, setAllTags] = useState(false);
  const [allAuthors, setAllAuthors] = useState(false);
  const { tags, authors } = counts;
  return (
    <Sheet visible={visible} onClose={onClose} title="Sort & filter">
      <Group title="Sort">
        <View style={styles.wrap}>
          {VAULT_SORTS.map((s) => (
            <Chip key={s.key} label={s.label} selected={sort === s.key} onPress={() => onSort(s.key)} />
          ))}
        </View>
      </Group>
      {tags.length ? (
        <Group title="Thematic Clusters">
          <View style={styles.wrap}>
            <Chip label={`All ${counts.passages}`} selected={!filter.tag} onPress={() => onFilter({ tag: null })} />
            {(allTags ? tags : tags.slice(0, TOP_TAGS)).map(({ tag, count }) => {
              const on = filter.tag?.toLowerCase() === tag.toLowerCase();
              return <Chip key={tag} label={`${tag} ${count}`} selected={on} onPress={() => onFilter({ tag: on ? null : tag })} />;
            })}
          </View>
          {!allTags && tags.length > TOP_TAGS ? <Button label={`Show all ${tags.length} tags`} kind="plain" onPress={() => setAllTags(true)} /> : null}
        </Group>
      ) : null}
      <Group title="Voices & Authors">
        <View>
          {(allAuthors ? authors : authors.slice(0, TOP_AUTHORS)).map(({ name, work, count }) => {
            const on = filter.author?.toLowerCase() === name.toLowerCase();
            return (
              <Pressable
                key={name}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                accessibilityLabel={`${name}, ${plural(count, 'slip')}`}
                onPress={() => onFilter({ author: on ? null : name })}
                style={({ pressed }) => [styles.author, on && { backgroundColor: theme.backgroundSelected }, pressed && { opacity: 0.6 }]}>
                <View style={styles.flex}>
                  <ThemedText type={on ? 'smallBold' : 'small'} numberOfLines={1}>
                    {name}
                  </ThemedText>
                  <ThemedText type="caption" themeColor="textSecondary" numberOfLines={1}>
                    {work}
                  </ThemedText>
                </View>
                <ThemedText type="smallBold" themeColor="textSecondary">
                  {count}
                </ThemedText>
              </Pressable>
            );
          })}
        </View>
        {!allAuthors && authors.length > TOP_AUTHORS ? (
          <Button label={`Show all ${authors.length} voices`} kind="plain" onPress={() => setAllAuthors(true)} />
        ) : null}
      </Group>
      <Button label={`Show ${plural(shown, 'slip')}`} onPress={onClose} />
    </Sheet>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.group}>
      <ThemedText type="smallBold">{title}</ThemedText>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  group: { gap: Spacing.two },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  author: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, minHeight: 48, paddingHorizontal: Spacing.two, borderRadius: Radius.md },
});
