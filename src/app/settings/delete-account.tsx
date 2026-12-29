import { useAuth } from '@clerk/expo';
import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { showToast } from '@/components/toast';
import { Button, Field } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { deleteAccount } from '@/lib/api/client';
import { describeError } from '@/lib/api/errors';
import { resetLocalData } from '@/lib/sync/bootstrap';

const PHRASE = 'DELETE';

/** Typed confirmation before deleting the account and everything in it (`DELETE /api/account`). */
export default function DeleteAccountScreen() {
  const theme = useTheme();
  const { userId, signOut } = useAuth();
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const armed = typed.trim() === PHRASE && !!userId;

  const run = async () => {
    if (!armed || busy) return;
    setBusy(true);
    setError(null);
    try {
      await deleteAccount();
    } catch (e) {
      setError(describeError(e, 'Could not delete your account. Please try again.'));
      setBusy(false);
      return;
    }
    // The account is gone whatever happens now, so this phone's copy goes too, even if signing out trips.
    await resetLocalData().catch(() => undefined);
    showToast('Your account was deleted');
    try {
      await signOut(); // the root layout then shows the sign-in screen
    } catch {
      setError('Your account was deleted. Close KAMI and open it again to finish signing out.');
    }
  };

  return (
    <ScrollView
      style={{ backgroundColor: theme.background }}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: Spacing.four, gap: Spacing.three }}>
      <ThemedText>
        This permanently deletes your KAMI account and everything in it, on this phone, the web and every other device: articles,
        highlights, notes, shelves, Compass, audio and your sign-in. It cannot be undone.
      </ThemedText>
      <ThemedText>
        Shared shelves you made are deleted for everyone on them. What you added to other people’s shelves stays, without your name.
      </ThemedText>
      <ThemedText themeColor="textSecondary">To keep a copy, export your library from Settings first.</ThemedText>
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
        <ThemedText type="small" selectable themeColor="danger" accessibilityLiveRegion="polite">
          {error}
        </ThemedText>
      ) : null}
      <Button label={busy ? 'Deleting…' : 'Delete my account'} kind="danger" onPress={run} disabled={!armed || busy} />
      <Button label="Cancel" kind="plain" onPress={() => router.back()} disabled={busy} />
    </ScrollView>
  );
}
