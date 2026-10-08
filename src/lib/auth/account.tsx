import { useAuth, useUser } from '@clerk/expo';
import { Alert } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui';
import { usePendingWrites } from '@/hooks/use-library';

/** Signed-in user's identity and sign-out (only rendered when Clerk is configured). */
export function AccountSection() {
  const { user } = useUser();
  const { signOut } = useAuth();
  const { data: pending } = usePendingWrites();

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
      <ThemedText selectable>{user?.primaryEmailAddress?.emailAddress ?? user?.username ?? 'Signed in'}</ThemedText>
      <Button label="Sign out" kind="danger" onPress={confirm} />
    </>
  );
}
