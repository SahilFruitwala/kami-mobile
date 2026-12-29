import { useUser } from '@clerk/expo';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { showToast } from '@/components/toast';
import { Button, Field } from '@/components/ui';
import { useTheme } from '@/hooks/use-theme';
import { Spacing } from '@/constants/theme';

/** Change the display name (web Settings → Account → Display name). Saved on the Clerk account. */
export default function NameScreen() {
  const { user } = useUser();
  const theme = useTheme();
  const [draft, setDraft] = useState(user?.fullName ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const name = draft.trim().replace(/\s+/g, ' ');
  const unchanged = name === (user?.fullName ?? '');

  const save = async () => {
    if (!user) return;
    if (!name) return setError("Name can't be empty.");
    const [firstName, ...rest] = name.split(' ');
    setSaving(true);
    setError(null);
    try {
      await user.update({ firstName, lastName: rest.join(' ') || undefined });
      showToast('Name updated');
      router.back();
    } catch {
      setError('Could not update your name — try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={[styles.page, { backgroundColor: theme.background }]}>
      <Field
        autoFocus
        autoCapitalize="words"
        autoComplete="name"
        placeholder="e.g. Ada Lovelace"
        maxLength={80}
        value={draft}
        onChangeText={setDraft}
        returnKeyType="done"
        onSubmitEditing={save}
        accessibilityLabel="Display name"
      />
      {error ? (
        <ThemedText type="small" themeColor="danger">
          {error}
        </ThemedText>
      ) : null}
      <Button label={saving ? 'Saving…' : 'Save'} onPress={save} disabled={saving || unchanged} />
    </View>
  );
}

const styles = StyleSheet.create({ page: { flex: 1, padding: Spacing.three, gap: Spacing.three } });
