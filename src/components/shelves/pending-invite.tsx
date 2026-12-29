import { router, usePathname } from 'expo-router';
import { useEffect } from 'react';

import { usePendingInvite } from '@/lib/shelf-invite';

/** Opens an invite link that reached the app, once signed in (the tabs only exist then). Renders nothing. */
export function PendingInvite() {
  const waiting = usePendingInvite((s) => s.invite != null);
  // Already there: the join screen takes the new one itself.
  const open = usePathname() === '/shelves/join';
  useEffect(() => {
    if (waiting && !open) router.push('/shelves/join');
  }, [waiting, open]);
  return null;
}
