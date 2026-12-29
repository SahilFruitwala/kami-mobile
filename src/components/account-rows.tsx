import { useAuth, useUser } from '@clerk/expo';
import { Column, Icon, RNHostView, Row, Spacer, Text } from '@expo/ui';
import { router } from 'expo-router';
import { Alert, Pressable } from 'react-native';

import { CharacterAvatar } from '@/components/character-avatar';
import { ActionRow, InfoRow, LinkRow } from '@/components/grouped-list';
import { useLibraryTotal, usePendingWrites } from '@/hooks/use-library';
import { useTheme } from '@/hooks/use-theme';
import { plural } from '@/lib/format';

/** Signed-in user's identity, server article count and sign-out (only rendered when Clerk is configured). */
export function AccountRows() {
  const { user } = useUser();
  const { signOut } = useAuth();
  const { data: pending } = usePendingWrites();
  const { data: total } = useLibraryTotal();

  const name = user?.fullName || user?.username || 'Signed in';
  const email = user?.primaryEmailAddress?.emailAddress;
  const count = total == null ? undefined : plural(total, 'article');

  const confirm = () =>
    Alert.alert(
      'Sign out?',
      pending
        ? `${pending} change${pending === 1 ? ' has' : 's have'} not synced yet and will be lost if you sign out.`
        : 'Your library stays safe in your account and returns when you sign back in.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Sign out', style: 'destructive', onPress: () => void signOut() },
      ],
    );

  return (
    <>
      <IdentityRow name={name} email={email} />
      <LinkRow title="Display name" value={user?.fullName || 'Not set'} onPress={() => router.push('/settings/name')} />
      {count ? <InfoRow title="Library" value={count} /> : null}
      <ActionRow title="Sign out" danger onPress={confirm} />
    </>
  );
}

// `navigate`, so a tap that reaches both the portrait and its row opens one screen.
const openPicker = () => router.navigate('/settings/avatar');

/** Portrait, name and email; opens the character picker. */
function IdentityRow({ name, email }: { name: string; email?: string }) {
  const theme = useTheme();
  return (
    <Row alignment="center" spacing={12} onPress={openPicker}>
      <RNHostView matchContents>
        {/* A React Native view keeps its own touches, so the portrait needs its own handler. */}
        <Pressable accessibilityRole="button" accessibilityLabel="Change your character" onPress={openPicker}>
          <CharacterAvatar />
        </Pressable>
      </RNHostView>
      <Column alignment="start" spacing={2}>
        <Text textStyle={{ color: theme.text, fontSize: 17 }}>{name}</Text>
        {email ? <Text textStyle={{ color: theme.textSecondary, fontSize: 14 }}>{email}</Text> : null}
      </Column>
      <Spacer flexible />
      {process.env.EXPO_OS === 'ios' ? <Icon name="chevron.right" size={13} color={theme.textSecondary} /> : null}
    </Row>
  );
}
