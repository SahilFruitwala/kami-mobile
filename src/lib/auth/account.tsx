import { useAuth, useUser } from '@clerk/expo';
import { Column, RNHostView, Row, Text } from '@expo/ui';
import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { Alert, StyleSheet } from 'react-native';

import { ActionRow, InfoRow } from '@/components/grouped-list';
import { usePendingWrites } from '@/hooks/use-library';
import { useTheme } from '@/hooks/use-theme';
import { libraryApi } from '@/lib/api/library';
import { serverReady } from '@/lib/server-ready';

/** Signed-in user's identity, server article count and sign-out (only rendered when Clerk is configured). */
export function AccountRows() {
  const { user } = useUser();
  const { signOut } = useAuth();
  const { data: pending } = usePendingWrites();
  const { data: total } = useQuery({
    queryKey: ['library-total'],
    queryFn: async () => (await libraryApi.page({ limit: 1 })).total,
    enabled: serverReady,
  });

  const name = user?.fullName || user?.username || 'Signed in';
  const email = user?.primaryEmailAddress?.emailAddress;
  const count = total == null ? undefined : `${total} article${total === 1 ? '' : 's'}`;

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
      <IdentityRow name={name} email={email} imageUrl={user?.hasImage ? user.imageUrl : null} />
      {count ? <InfoRow title="Library" value={count} /> : null}
      <ActionRow title="Sign out" danger onPress={confirm} />
    </>
  );
}

/** Avatar (when the account has one), name and email. */
function IdentityRow({ name, email, imageUrl }: { name: string; email?: string; imageUrl: string | null }) {
  const theme = useTheme();
  return (
    <Row alignment="center" spacing={12}>
      {imageUrl ? (
        <RNHostView matchContents>
          <Image source={imageUrl} style={styles.avatar} contentFit="cover" accessibilityLabel={`${name}'s profile picture`} />
        </RNHostView>
      ) : null}
      <Column alignment="start" spacing={2}>
        <Text textStyle={{ color: theme.text, fontSize: 17 }}>{name}</Text>
        {email ? <Text textStyle={{ color: theme.textSecondary, fontSize: 14 }}>{email}</Text> : null}
      </Column>
    </Row>
  );
}

const styles = StyleSheet.create({
  avatar: { width: 44, height: 44, borderRadius: 22 },
});
