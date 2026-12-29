import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { RequireServer } from '@/components/require-server';
import { ThemedText } from '@/components/themed-text';
import { showToast } from '@/components/toast';
import { Button, Empty, Field } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useKindle, useSaveKindle, useSendToKindle } from '@/hooks/use-kindle';
import { useTheme } from '@/hooks/use-theme';
import type { KindleView } from '@/lib/api/kindle';
import { describeError } from '@/lib/api/errors';
import { parseKindleAddress } from '@/lib/kindle-address';

/**
 * Where Send to Kindle delivers (web Settings → Kindle). Opened from the reader with an `articleId`,
 * it sends that article as soon as the address is saved.
 */
export default function KindleScreen() {
  const theme = useTheme();
  return (
    <View style={[styles.flex, { backgroundColor: theme.background }]}>
      <RequireServer what="Kindle settings">
        <Kindle />
      </RequireServer>
    </View>
  );
}

function Kindle() {
  const { data, error, unsupported, refetch, isFetching } = useKindle();
  if (data?.enabled) return <AddressForm view={data} />;
  if (data || unsupported) return <Empty icon="tablet-portrait-outline" title="Not set up" hint="Sending to Kindle isn't set up on this server." />;
  if (!error) return <Empty icon="hourglass-outline" title="Loading…" />;
  return (
    <>
      <Empty icon="alert-circle-outline" title="Could not load your Kindle settings" hint={describeError(error)} />
      <Button label={isFetching ? 'Trying…' : 'Try again'} kind="plain" disabled={isFetching} onPress={() => void refetch()} style={{ margin: Spacing.three }} />
    </>
  );
}

function AddressForm({ view }: { view: KindleView }) {
  const theme = useTheme();
  const { articleId } = useLocalSearchParams<{ articleId?: string }>();
  const [draft, setDraft] = useState(view.email ?? '');
  const [error, setError] = useState<string | null>(null);
  const save = useSaveKindle();
  const send = useSendToKindle(articleId ?? '');
  const busy = save.isPending || send.isPending;

  const submit = async () => {
    if (busy) return;
    const email = parseKindleAddress(draft);
    if (!email) return setError('Enter your Kindle address, like name@kindle.com.');
    setError(null);
    try {
      await save.mutateAsync(email);
    } catch (e) {
      return setError(describeError(e, 'Could not save that address.'));
    }
    if (articleId) {
      // The hook reports the result; after a failure, stay so it can be tried again.
      const sent = await send.mutateAsync().then(() => true, () => false);
      if (!sent) return;
    } else showToast('Kindle address saved');
    router.back();
  };

  const from = view.from;
  const label = articleId ? 'Save and send' : 'Save';

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <ThemedText type="smallBold">Kindle email address</ThemedText>
      <Field
        autoFocus={!view.email}
        keyboardType="email-address"
        autoComplete="off"
        placeholder="name@kindle.com"
        value={draft}
        onChangeText={(text) => {
          setDraft(text);
          setError(null);
        }}
        returnKeyType="done"
        onSubmitEditing={() => void submit()}
        accessibilityLabel="Kindle email address"
      />
      {error ? (
        <ThemedText type="small" themeColor="danger" accessibilityRole="alert">
          {error}
        </ThemedText>
      ) : null}
      <Button label={save.isPending ? 'Saving…' : send.isPending ? 'Sending…' : label} onPress={() => void submit()} disabled={busy || !draft.trim()} />

      {from ? (
        <View style={[styles.sender, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
          <ThemedText type="smallBold">Approve this sender in Amazon</ThemedText>
          <ThemedText selectable>{from}</ThemedText>
          <Button
            label="Copy sender address"
            kind="plain"
            icon="copy-outline"
            onPress={() => {
              void Clipboard.setStringAsync(from).then(() => showToast('Sender address copied'));
            }}
          />
        </View>
      ) : null}
      <ThemedText type="small" themeColor="textSecondary">
        Amazon only accepts mail from senders you approve. In Amazon, open Manage Your Content and Devices → Preferences → Personal Document Settings, and add the
        address above to the approved senders. Your Kindle’s own address is listed there too.
      </ThemedText>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: Spacing.three, gap: Spacing.three },
  sender: { gap: Spacing.two, padding: Spacing.three, borderRadius: Radius.lg, borderWidth: StyleSheet.hairlineWidth },
});
