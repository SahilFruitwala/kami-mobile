import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, ChipRow, Field, Sheet, type IconName } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useCreateSharedShelf } from '@/hooks/use-shared-shelves';
import { useTheme } from '@/hooks/use-theme';
import { describeError } from '@/lib/api/errors';
import type { ShelfTab } from '@/lib/api/types';
import { MAX_SHELF_NAME, SHELF_THINGS, type ItemShelf, type SharedShelfSummary } from '@/lib/shelf-sharing';

type ShelfChipProps = { icon: IconName; label: string; hint?: string; selected?: boolean; onPress: () => void };

function ShelfChip({ icon, label, hint, selected = false, onPress }: ShelfChipProps) {
  const theme = useTheme();
  const color = selected ? theme.background : theme.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={hint ? `${label}, ${hint}` : label}
      hitSlop={{ top: 4, bottom: 4 }}
      onPress={onPress}
      style={[styles.chip, { backgroundColor: selected ? theme.text : theme.backgroundElement, borderColor: theme.border }]}>
      <Ionicons name={icon} size={13} color={color} />
      <ThemedText type="small" numberOfLines={1} style={[styles.chipLabel, { color }]}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

/** Your own shelf, the ones shared with you, joining one, and (if you may) a new one. */
export function ShelfSwitcher({
  ownName,
  shelves,
  current,
  canCreate,
  onPick,
  onJoin,
  onCreate,
}: {
  ownName: string;
  shelves: SharedShelfSummary[];
  current: string | undefined;
  canCreate: boolean;
  onPick: (id: string | undefined) => void;
  onJoin: () => void;
  onCreate: () => void;
}) {
  return (
    <ChipRow>
      <ShelfChip icon="lock-closed" label={ownName} selected={!current} onPress={() => current && onPick(undefined)} />
      {shelves.map((s) => (
        <ShelfChip key={s.id} icon="people" label={s.name} hint="shared shelf" selected={s.id === current} onPress={() => s.id !== current && onPick(s.id)} />
      ))}
      {canCreate ? <ShelfChip icon="add" label="New shared shelf" onPress={onCreate} /> : null}
      <ShelfChip icon="key-outline" label="Join with a code" onPress={onJoin} />
    </ChipRow>
  );
}

/** On an item: which shared shelf it is on, and what that means. */
export function SharedItemNote({ shelf }: { shelf: ItemShelf }) {
  const theme = useTheme();
  const by = shelf.addedBy;
  return (
    <View style={[styles.note, { backgroundColor: theme.backgroundElement }]}>
      <Ionicons name="people-outline" size={16} color={theme.textSecondary} style={styles.noteIcon} />
      <ThemedText type="small" themeColor="textSecondary" style={styles.flex}>
        On the shared shelf <ThemedText type="smallBold">{shelf.name}</ThemedText>
        {by ? `, added by ${by.isYou ? 'you' : by.name}` : ''}. Everyone on it sees and changes the same notes and progress.
      </ThemedText>
    </View>
  );
}

type NewShelfProps = { visible: boolean; type: ShelfTab; onClose: () => void; onCreated: (id: string) => void };

export function NewSharedShelfSheet({ visible, type, onClose, onCreated }: NewShelfProps) {
  return (
    <Sheet visible={visible} onClose={onClose} title="New shared shelf">
      <ThemedText type="small" themeColor="textSecondary">
        A separate shelf of {SHELF_THINGS[type]} for you and the people you invite. Everyone on it can add, change and remove things, and shares the
        same notes and progress. Your own shelf stays private.
      </ThemedText>
      {visible ? <NewShelfForm type={type} onCreated={onCreated} /> : null}
    </Sheet>
  );
}

function NewShelfForm({ type, onCreated }: Pick<NewShelfProps, 'type' | 'onCreated'>) {
  const [name, setName] = useState('');
  const create = useCreateSharedShelf();
  const submit = () => {
    if (!name.trim() || create.isPending) return;
    create.mutate({ name: name.trim(), type }, { onSuccess: ({ id }) => onCreated(id) });
  };
  return (
    <>
      <Field
        accessibilityLabel="Shelf name"
        placeholder="Movie night"
        value={name}
        onChangeText={setName}
        maxLength={MAX_SHELF_NAME}
        autoCapitalize="sentences"
        returnKeyType="done"
        onSubmitEditing={submit}
      />
      {create.isError ? (
        <ThemedText type="small" themeColor="danger" accessibilityRole="alert">
          {describeError(create.error, "Couldn't make that shelf.")}
        </ThemedText>
      ) : null}
      <Button label={create.isPending ? 'Making…' : 'Make shelf'} disabled={!name.trim() || create.isPending} onPress={submit} />
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 36,
    paddingHorizontal: 14,
    borderRadius: Radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  chipLabel: { maxWidth: 220 },
  note: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.two, padding: Spacing.three, borderRadius: Radius.lg },
  noteIcon: { marginTop: 2 },
});
