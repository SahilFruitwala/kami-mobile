import { router } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';

import { RequireServer } from '@/components/require-server';
import { ThemedText } from '@/components/themed-text';
import { showToast } from '@/components/toast';
import { Button, Field } from '@/components/ui';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useJoinSharedShelf, useShelfInvite } from '@/hooks/use-shared-shelves';
import { useTheme } from '@/hooks/use-theme';
import { describeError } from '@/lib/api/errors';
import type { ShelfTab } from '@/lib/api/types';
import { dropInvite, usePendingInvite } from '@/lib/shelf-invite';
import { SHELF_THINGS, codeFromInput } from '@/lib/shelf-sharing';

/**
 * Answer an invite to a shared shelf (web `/shelves/join`). Opening it joins nothing: you see whose
 * shelf it is and how you'll appear on it, then decide.
 */
export default function JoinShelfScreen() {
  const theme = useTheme();
  const arrived = usePendingInvite((s) => s.invite);
  const [taken, setTaken] = useState(arrived);
  const [invite, setInvite] = useState(arrived ?? { code: null, bad: false });

  // Another link can arrive while this is open.
  if (arrived && arrived !== taken) {
    setTaken(arrived);
    setInvite(arrived);
  }
  useEffect(() => {
    if (arrived) dropInvite();
  }, [arrived]);

  return (
    <View style={[styles.flex, { backgroundColor: theme.background }]}>
      <RequireServer what="Shared shelves">
        <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>
            {invite.code ? (
              <Invite key={invite.code} code={invite.code} onAnother={() => setInvite({ code: null, bad: false })} />
            ) : (
              <EnterCode key={String(invite.bad)} badLink={invite.bad} onCode={(code) => setInvite({ code, bad: false })} />
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      </RequireServer>
    </View>
  );
}

const leave = () => (router.canGoBack() ? router.back() : router.replace('/shelves'));
const openShelf = (id: string, type: ShelfTab) => router.dismissTo({ pathname: '/shelves', params: { tab: type, shelf: id } });

function EnterCode({ badLink, onCode }: { /** They followed a link whose code isn't one, such as a link cut short. */ badLink: boolean; onCode: (code: string) => void }) {
  const [text, setText] = useState('');
  const [error, setError] = useState(badLink ? 'That invite link is broken or cut short. Ask for it again, or type the code here.' : '');

  const submit = () => {
    const code = codeFromInput(text);
    if (code) onCode(code);
    else setError('That isn’t an invite code. It has 16 letters and numbers.');
  };

  return (
    <>
      <ThemedText type="heading">Join a shared shelf</ThemedText>
      <Field
        autoFocus
        accessibilityLabel="Invite code or link"
        placeholder="ABCD-1234-EFGH-5678"
        value={text}
        onChangeText={(t) => {
          setText(t);
          setError('');
        }}
        autoCapitalize="characters"
        returnKeyType="go"
        onSubmitEditing={submit}
      />
      <ThemedText type="caption" themeColor="textSecondary">
        Type the code, or paste the whole invite link.
      </ThemedText>
      <Problem text={error} />
      <Button label="Continue" onPress={submit} disabled={!text.trim()} />
    </>
  );
}

function Invite({ code, onAnother }: { code: string; onAnother: () => void }) {
  const theme = useTheme();
  const invite = useShelfInvite(code);
  const join = useJoinSharedShelf();

  if (invite.isPending) {
    return (
      <View style={styles.opening}>
        <ActivityIndicator color={theme.textSecondary} />
        <ThemedText themeColor="textSecondary">Opening the invite…</ThemedText>
      </View>
    );
  }
  if (!invite.data) {
    return (
      <>
        <ThemedText type="heading">Can’t open this invite</ThemedText>
        <ThemedText themeColor="textSecondary" accessibilityRole="alert">
          {describeError(invite.error, 'Something went wrong. Please try again.')}
        </ThemedText>
        <Button label="Enter another code" onPress={onAnother} />
        <Button label="Try again" kind="plain" onPress={() => void invite.refetch()} disabled={invite.isFetching} />
        <Button label="Back to KAMI" kind="plain" onPress={leave} />
      </>
    );
  }

  const { name, type, ownerName, memberCount, youAppearAs, joinedId } = invite.data;
  if (joinedId) {
    return (
      <>
        <ThemedText type="heading">You’re already on “{name}”</ThemedText>
        <Button label="Open the shelf" onPress={() => openShelf(joinedId, type)} />
      </>
    );
  }

  return (
    <>
      <View>
        <ThemedText type="small" themeColor="textSecondary">
          {ownerName} invited you to a shared shelf
        </ThemedText>
        <ThemedText type="title">{name}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          A shelf of {SHELF_THINGS[type]}, with {memberCount} {memberCount === 1 ? 'person' : 'people'} on it.
        </ThemedText>
      </View>
      <View style={styles.points}>
        <Point>
          Others will see you as <ThemedText type="smallBold">{youAppearAs}</ThemedText>, and what you do on this shelf.
        </Point>
        <Point>Everyone on it can add, change and remove things, and shares notes and progress.</Point>
        <Point>The rest of your library stays private.</Point>
      </View>
      <Problem text={join.isError ? describeError(join.error, "Couldn't join. Please try again.") : ''} />
      <Button
        label={join.isPending ? 'Joining…' : 'Join shelf'}
        disabled={join.isPending}
        onPress={() =>
          join.mutate(code, {
            onSuccess: (shelf) => {
              showToast(`You joined “${name}”`);
              openShelf(shelf.id, shelf.type);
            },
          })
        }
      />
      <Button label="Not now" kind="plain" onPress={leave} />
    </>
  );
}

const Point = ({ children }: { children: ReactNode }) => (
  <View style={styles.point}>
    <ThemedText type="small">•</ThemedText>
    <ThemedText type="small" style={styles.flex}>
      {children}
    </ThemedText>
  </View>
);

const Problem = ({ text }: { text: string }) =>
  text ? (
    <ThemedText type="small" themeColor="danger" accessibilityRole="alert">
      {text}
    </ThemedText>
  ) : null;

const styles = StyleSheet.create({
  flex: { flex: 1 },
  body: { padding: Spacing.four, gap: Spacing.three, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center' },
  opening: { alignItems: 'center', gap: Spacing.two, paddingVertical: Spacing.five },
  points: { gap: Spacing.two },
  point: { flexDirection: 'row', gap: Spacing.two },
});
