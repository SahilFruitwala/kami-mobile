import { useUser } from '@clerk/expo';
import { useState } from 'react';

import { authEnabled } from '@/lib/auth/provider';

import { ThemedText } from './themed-text';
import { Button, Field, Sheet } from './ui';

/**
 * After sign-up, ask once what to call the user (web `NameOnboarding`). Skippable; asks again on
 * the next launch until a name is set.
 */
export function NamePrompt() {
  return authEnabled ? <ClerkNamePrompt /> : null;
}

function ClerkNamePrompt() {
  const { isLoaded, user } = useUser();
  const [skipped, setSkipped] = useState(false);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const hasName = !!(user?.fullName?.trim() || user?.firstName?.trim() || user?.username?.trim());
  const open = isLoaded && !!user && !hasName && !skipped;

  const save = async () => {
    const name = draft.trim();
    if (!user || !name) return setError('Tell us what to call you — or skip for now.');
    const [firstName, ...rest] = name.split(/\s+/);
    setSaving(true);
    setError(null);
    try {
      await user.update({ firstName, lastName: rest.join(' ') || undefined });
    } catch {
      setError('Could not save your name — try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet visible={open} onClose={() => setSkipped(true)} title="What should we call you?">
      <ThemedText themeColor="textSecondary">Your name shows in Settings. You can change it any time on the web.</ThemedText>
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
      />
      {error ? (
        <ThemedText type="small" themeColor="danger">
          {error}
        </ThemedText>
      ) : null}
      <Button label={saving ? 'Saving…' : 'Save name'} onPress={save} disabled={saving} />
      <Button label="Skip for now" kind="plain" onPress={() => setSkipped(true)} />
    </Sheet>
  );
}
