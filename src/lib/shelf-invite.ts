import { create } from 'zustand';

import { codeFromInput } from '@/lib/shelf-sharing';

/** An invite link that reached the app. `bad`: it had a code, but not one that can be right. */
export type InviteLink = { code: string | null; bad: boolean };

/** The invite in an address that opened the app (`…/shelves/join#CODE`), or null if it isn't one. */
export function inviteFromPath(path: string): InviteLink | null {
  const match = /^(?:[^?#]*\/)?shelves\/join\/?(?:\?[^#]*)?(?:#(.*))?$/.exec(path);
  if (!match) return null;
  if (!match[1]) return { code: null, bad: false };
  const code = codeFromInput(match[1]);
  return { code, bad: code === null };
}

/**
 * The invite waiting to be answered. In memory only, so it survives signing in but not a restart,
 * and never sits in a route's address (web keeps it in the tab's session storage). The join screen
 * takes it as soon as it opens, so it can't be left for the next account.
 */
export const usePendingInvite = create<{ invite: InviteLink | null }>(() => ({ invite: null }));

export const keepInvite = (invite: InviteLink) => usePendingInvite.setState({ invite });
export const dropInvite = () => usePendingInvite.setState({ invite: null });
