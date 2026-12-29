import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { showToast } from '@/components/toast';
import { Button, Field, IconButton, Sheet } from '@/components/ui';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useFolderCounts, useFolders, useTags } from '@/hooks/use-library';
import { useTheme } from '@/hooks/use-theme';
import { addFolder, deleteTag, removeFolder, renameFolder, renameTag } from '@/lib/library-actions';
import { LIBRARY_LIMITS } from '@/lib/library-item';

type Editing = { kind: 'folder'; id: string; name: string } | { kind: 'tag'; name: string } | null;

const plural = (n: number) => `${n} article${n === 1 ? '' : 's'}`;

/** Folder CRUD and library-wide tag rename / delete. */
export default function OrganizeScreen() {
  const theme = useTheme();
  const { data: folders } = useFolders();
  const { data: counts } = useFolderCounts();
  const { data: tags } = useTags();
  const [newFolder, setNewFolder] = useState('');
  const [editing, setEditing] = useState<Editing>(null);
  const [draft, setDraft] = useState('');

  const create = async () => {
    if (!newFolder.trim()) return;
    const made = await addFolder(newFolder);
    if (made.ok) setNewFolder('');
    else showToast(made.error);
  };

  const edit = (e: NonNullable<Editing>) => {
    setDraft(e.name);
    setEditing(e);
  };

  const saveEdit = () => {
    if (!editing || !draft.trim()) return;
    if (editing.kind === 'folder') void renameFolder(editing.id, draft);
    else void renameTag(editing.name, draft.replace(/^#/, ''));
    setEditing(null);
  };

  const confirmRemoveFolder = (id: string, name: string) =>
    Alert.alert(`Delete folder “${name}”?`, 'Its articles stay in your library, just without a folder.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => void removeFolder(id) },
    ]);

  const confirmRemoveTag = (tag: string, n: number) =>
    Alert.alert(`Remove #${tag}?`, `It comes off ${plural(n)}. The articles stay.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => void deleteTag(tag) },
    ]);

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <ThemedText type="caption" themeColor="textSecondary">
        FOLDERS
      </ThemedText>
      <View style={styles.inline}>
        <Field placeholder="New folder" value={newFolder} onChangeText={setNewFolder} onSubmitEditing={() => void create()} returnKeyType="done" autoCapitalize="sentences" style={styles.flex} maxLength={LIBRARY_LIMITS.folderName} />
        <Button label="Add" onPress={() => void create()} disabled={!newFolder.trim()} />
      </View>
      {(folders ?? []).length === 0 ? (
        <ThemedText type="small" themeColor="textSecondary">
          No folders yet. Folders group articles; an article lives in at most one.
        </ThemedText>
      ) : (
        <View style={[styles.group, { borderColor: theme.border, backgroundColor: theme.backgroundElement }]}>
          {(folders ?? []).map((f, i) => (
            <Row
              key={f.id}
              first={i === 0}
              title={f.name}
              detail={plural(counts?.[f.id] ?? 0)}
              onPress={() => router.dismissTo({ pathname: '/', params: { folder: f.id } })}
              onEdit={() => edit({ kind: 'folder', id: f.id, name: f.name })}
              onRemove={() => confirmRemoveFolder(f.id, f.name)}
            />
          ))}
        </View>
      )}

      <ThemedText type="caption" themeColor="textSecondary" style={styles.section}>
        TAGS
      </ThemedText>
      {(tags ?? []).length === 0 ? (
        <ThemedText type="small" themeColor="textSecondary">
          No tags yet. Add them from an article’s details.
        </ThemedText>
      ) : (
        <View style={[styles.group, { borderColor: theme.border, backgroundColor: theme.backgroundElement }]}>
          {(tags ?? []).map((t, i) => (
            <Row
              key={t.tag}
              first={i === 0}
              title={`#${t.tag}`}
              detail={plural(t.count)}
              onPress={() => router.dismissTo({ pathname: '/', params: { tag: t.tag } })}
              onEdit={() => edit({ kind: 'tag', name: t.tag })}
              onRemove={() => confirmRemoveTag(t.tag, t.count)}
            />
          ))}
        </View>
      )}

      <Sheet visible={editing != null} onClose={() => setEditing(null)} title={editing?.kind === 'folder' ? 'Rename folder' : 'Rename tag'}>
        <Field value={draft} onChangeText={setDraft} autoFocus onSubmitEditing={saveEdit} returnKeyType="done" maxLength={editing?.kind === 'folder' ? LIBRARY_LIMITS.folderName : 28} />
        {editing?.kind === 'tag' ? (
          <ThemedText type="small" themeColor="textSecondary">
            Renames it on every article. If the new name already exists, the two merge.
          </ThemedText>
        ) : null}
        <Button label="Save" onPress={saveEdit} disabled={!draft.trim()} />
      </Sheet>
    </ScrollView>
  );
}

function Row({ title, detail, first, onPress, onEdit, onRemove }: { title: string; detail: string; first: boolean; onPress: () => void; onEdit: () => void; onRemove: () => void }) {
  const theme = useTheme();
  return (
    <View style={[styles.row, !first && { borderTopColor: theme.border, borderTopWidth: StyleSheet.hairlineWidth }]}>
      <Pressable accessibilityRole="button" accessibilityHint="Show these articles" onPress={onPress} style={styles.flex}>
        <ThemedText>{title}</ThemedText>
        <ThemedText type="caption" themeColor="textSecondary">
          {detail}
        </ThemedText>
      </Pressable>
      <IconButton name="create-outline" label={`Rename ${title}`} onPress={onEdit} />
      <IconButton name="trash-outline" label={`Delete ${title}`} color={theme.danger} onPress={onRemove} />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: Spacing.three, gap: Spacing.two, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center', paddingBottom: Spacing.six },
  inline: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  section: { marginTop: Spacing.four },
  group: { borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingLeft: Spacing.three, paddingRight: Spacing.two, paddingVertical: Spacing.two },
});
