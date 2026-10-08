import { useAuth } from '@clerk/expo';
import { useHostedAuth } from '@clerk/expo/hosted-auth';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, AppState, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { setTokenProvider, setUnauthorizedHandler } from '@/lib/api/client';
import { resetLocalData, syncLibrary } from '@/lib/sync/bootstrap';
import { flushOutbox } from '@/lib/sync/outbox-runner';

import { authEnabled } from './provider';

/** Shows the sign-in screen until there is a session; then wires the API token and runs sync. */
export function AuthGate({ children }: { children: ReactNode }) {
  if (!authEnabled) return <>{children}</>;
  return <ClerkGate>{children}</ClerkGate>;
}

function ClerkGate({ children }: { children: ReactNode }) {
  const { isLoaded, isSignedIn, userId, getToken, signOut } = useAuth();
  const wiped = useRef(false);

  useEffect(() => {
    setTokenProvider(() => getToken());
    setUnauthorizedHandler(null);
  }, [getToken]);

  // A signed-out device must hold no one's data.
  useEffect(() => {
    if (isLoaded && !isSignedIn && !wiped.current) {
      wiped.current = true;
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

  if (!isLoaded) return <Splash />;
  if (!isSignedIn || !userId) return <SignIn />;
  return (
    <>
      <SessionSync userId={userId} />
      {children}
    </>
  );
}

const MIN_RESYNC_MS = 60_000;

/** Pull the library on sign-in and whenever the app returns to the foreground. */
function SessionSync({ userId }: { userId: string }) {
  const last = useRef(0);

  useEffect(() => {
    const run = () => {
      if (Date.now() - last.current < MIN_RESYNC_MS) return;
      last.current = Date.now();
      // Send local edits first so the pull can't clobber them, then pull.
      void flushOutbox()
        .then(() => syncLibrary(userId))
        .then(() => flushOutbox())
        .catch(() => {
          last.current = 0; // offline / transient: try again next time
        });
    };
    run();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && run());
    return () => sub.remove();
  }, [userId]);

  return null;
}

function Splash() {
  const theme = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: theme.background, alignItems: 'center', justifyContent: 'center' }}>
      <ActivityIndicator color={theme.textSecondary} />
    </View>
  );
}

function SignIn() {
  const theme = useTheme();
  const { startHostedAuth } = useHostedAuth();
  const [busy, setBusy] = useState<'sign-in' | 'sign-up' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const go = async (mode: 'sign-in' | 'sign-up') => {
    setBusy(mode);
    setError(null);
    try {
      await startHostedAuth({ mode });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not sign in. Please try again.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }}>
      <View style={{ flex: 1, justifyContent: 'center', padding: Spacing.four, gap: Spacing.three }}>
        <ThemedText type="title">KAMI</ThemedText>
        <ThemedText themeColor="textSecondary">A calm place to read. Sign in with your KAMI account to open your library.</ThemedText>
        <Button label={busy === 'sign-in' ? 'Opening…' : 'Sign in'} onPress={() => go('sign-in')} disabled={busy !== null} />
        <Button label="Create an account" kind="plain" onPress={() => go('sign-up')} disabled={busy !== null} />
        {error ? (
          <ThemedText type="small" selectable style={{ color: '#C0392B' }}>
            {error}
          </ThemedText>
        ) : null}
      </View>
    </SafeAreaView>
  );
}
