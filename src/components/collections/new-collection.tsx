import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Field } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { createCollection } from '@/lib/collection-actions';
import { COLLECTION_LIMITS } from '@/lib/collections';

/** Name a collection and make it. `onCreated` gets its id. */
export function NewCollection({ onCreated }: { onCreated: (id: string) => void }) {
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);

  const create = async () => {
    if (!name.trim()) return;
    const res = await createCollection(name);
    setError(res.ok ? null : res.error);
    if (!res.ok) return;
    setName('');
    onCreated(res.id);
  };

  return (
    <View style={styles.form}>
      <View style={styles.row}>
        <Field
          placeholder="New collection…"
          accessibilityLabel="New collection name"
          value={name}
          onChangeText={setName}
          onSubmitEditing={() => void create()}
          returnKeyType="done"
          autoCapitalize="sentences"
          maxLength={COLLECTION_LIMITS.name}
          style={styles.flex}
        />
        <Button label="Create" onPress={() => void create()} disabled={!name.trim()} />
      </View>
      {error ? (
        <ThemedText type="small" themeColor="danger" accessibilityRole="alert">
          {error}
        </ThemedText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: Spacing.two },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  flex: { flex: 1, minWidth: 0 },
});
