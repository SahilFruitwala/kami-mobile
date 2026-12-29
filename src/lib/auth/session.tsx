import { useAuth } from '@clerk/expo';
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import { setAiConsentProvider, setTokenProvider, setUnauthorizedHandler } from '@/lib/api/client';
import { clearBulkSave } from '@/lib/bulk-save-store';
import { usePrefs } from '@/lib/prefs';
import { queryClient } from '@/lib/query-client';
import { resetLocalData, syncNow } from '@/lib/sync/bootstrap';
import { flushOutbox } from '@/lib/sync/outbox-runner';

import { authEnabled } from './provider';

setAiConsentProvider(() => usePrefs.getState().prefs.aiConsent);

export type AuthState = {
  /** Clerk has restored (or ruled out) a session. */
  ready: boolean;
  /** Signed in — or running local-only, where there is no account to sign in to. */
  signedIn: boolean;
};

function useClerkState(): AuthState {
  const { isLoaded, isSignedIn, userId } = useAuth();
  return { ready: isLoaded, signedIn: !!isSignedIn && !!userId };
}

const localState: AuthState = { ready: true, signedIn: true };
const useLocalState = () => localState;

/** Where the app stands on auth; drives the route guards in the root layout. */
export const useAuthState: () => AuthState = authEnabled ? useClerkState : useLocalState;

/** Wires the API token, wipes local data on sign-out and syncs while signed in. Renders nothing. */
export function AuthEffects() {
  return authEnabled ? <ClerkEffects /> : null;
}

function ClerkEffects() {
  const { isLoaded, isSignedIn, userId, getToken, signOut } = useAuth();
  const wiped = useRef(false);

  useEffect(() => {
    setTokenProvider((opts) => getToken({ skipCache: opts?.fresh }));
  }, [getToken]);

  // A signed-out device must hold no one's data.
  useEffect(() => {
    if (isLoaded && !isSignedIn && !wiped.current) {
      wiped.current = true;
      // Cached server data (shelves…) belongs to the previous account too.
      queryClient.clear();
      clearBulkSave();
      // The next person to sign in answers for themselves.
      usePrefs.getState().setPrefs({ aiConsent: false });
      void resetLocalData();
    }
    if (isSignedIn) wiped.current = false;
  }, [isLoaded, isSignedIn]);

  // If the server rejects a session we thought was valid, end it instead of failing silently.
  useEffect(() => {
    if (!isSignedIn) return;
    setUnauthorizedHandler(() => void signOut());
    return () => setUnauthorizedHandler(null);
  }, [isSignedIn, signOut]);

  return isSignedIn && userId ? <SessionSync userId={userId} /> : null;
}

const MIN_RESYNC_MS = 60_000;

/** Pull the library on sign-in and whenever the app returns to the foreground. */
function SessionSync({ userId }: { userId: string }) {
  const last = useRef(0);

  useEffect(() => {
    const run = () => {
      if (Date.now() - last.current < MIN_RESYNC_MS) return;
      last.current = Date.now();
      void syncNow(userId).catch(() => {
        last.current = 0; // offline / transient: try again next time
      });
    };
    run();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && run());
    return () => sub.remove();
  }, [userId]);

  return null;
}

/** Pull-to-refresh for the library: a full sync when signed in, otherwise just replay queued writes. */
export const useSyncNow: () => () => Promise<void> = authEnabled
  ? function useClerkSyncNow() {
      const { userId } = useAuth();
      return async () => {
        if (userId) await syncNow(userId);
      };
    }
  : function useLocalSyncNow() {
      return flushOutbox;
    };
