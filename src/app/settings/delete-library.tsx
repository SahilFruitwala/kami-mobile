import { useAuth } from '@clerk/expo';
import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Field } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { describeError } from '@/lib/api/errors';
import { deleteLibraryEverywhere } from '@/lib/sync/bootstrap';

const PHRASE = 'DELETE';

/** Typed confirmation before wiping the account's library (`DELETE /api/library`). */
export default function DeleteLibraryScreen() {
  const theme = useTheme();
  const { userId } = useAuth();
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const armed = typed.trim() === PHRASE && !!userId;

  const run = async () => {
    if (!armed || busy || !userId) return;
    setBusy(true);
    setError(null);
    try {
      await deleteLibraryEverywhere(userId);
      router.back();
    } catch (e) {
      setError(describeError(e, 'Could not delete your library. Nothing was removed.'));
      setBusy(false);
    }
  };

  return (
    <ScrollView
      style={{ backgroundColor: theme.background }}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: Spacing.four, gap: Spacing.three }}>
      <ThemedText>
        This permanently deletes every saved article, highlight, note and folder from your KAMI account — on this phone, the web
        and every other device. Shelves and Compass are not affected. It cannot be undone.
      </ThemedText>
      <ThemedText themeColor="textSecondary">Consider exporting your library from Settings first.</ThemedText>
      <ThemedText type="smallBold">Type {PHRASE} to confirm</ThemedText>
      <Field
        value={typed}
        onChangeText={setTyped}
        autoCapitalize="characters"
        autoCorrect={false}
        editable={!busy}
        placeholder={PHRASE}
        returnKeyType="done"
        onSubmitEditing={run}
      />
      {error ? (
        <ThemedText type="small" selectable themeColor="danger">
          {error}
        </ThemedText>
      ) : null}
      <Button label={busy ? 'Deleting…' : 'Delete everything'} kind="danger" onPress={run} disabled={!armed || busy} />
      <Button label="Cancel" kind="plain" onPress={() => router.back()} disabled={busy} />
    </ScrollView>
  );
}
