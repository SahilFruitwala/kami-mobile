import { inviteFromPath, keepInvite } from '@/lib/shelf-invite';

/**
 * Send OS share-sheet launches (expo-sharing opens `<scheme>://expo-sharing`) to the share screen.
 * An invite to a shared shelf is kept, and `PendingInvite` opens it once someone is signed in.
 */
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }) {
  const invite = inviteFromPath(path);
  if (invite) {
    keepInvite(invite);
    return initial ? '/' : null;
  }
  try {
    if (new URL(path).hostname === 'expo-sharing') return '/share';
  } catch {
    // relative paths are ordinary deep links
  }
  return path;
}
