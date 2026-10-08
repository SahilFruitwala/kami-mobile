import { useAuth, useUser } from '@clerk/expo';
import { useQuery } from '@tanstack/react-query';
import { Alert } from 'react-native';

import { ActionRow, InfoRow } from '@/components/grouped-list';
import { usePendingWrites } from '@/hooks/use-library';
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
      <InfoRow title={name} detail={email} />
      {count ? <InfoRow title="Library" value={count} /> : null}
      <ActionRow title="Sign out" danger onPress={confirm} />
    </>
  );
}
