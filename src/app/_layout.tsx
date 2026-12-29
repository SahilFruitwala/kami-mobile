import '@/global.css';

import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { Fraunces_400Regular, Fraunces_600SemiBold, Fraunces_700Bold } from '@expo-google-fonts/fraunces';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { QueryClientProvider } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useColorScheme } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { NarrationHost } from '@/components/player/narration-host';
import { Toaster } from '@/components/toast';
import { Colors } from '@/constants/theme';
import { AuthProvider, authEnabled } from '@/lib/auth/provider';
import { AuthEffects, useAuthState } from '@/lib/auth/session';
import { seedDevData } from '@/lib/dev-seed';
import { retryPendingSaves } from '@/lib/library-actions';
import { usePrefs } from '@/lib/prefs';
import { queryClient } from '@/lib/query-client';
import { startOutboxTriggers } from '@/lib/sync/outbox-runner';

// Keep the splash up until we know whether there is a session.
void SplashScreen.preventAutoHideAsync();

/** Pushed screens with a native header (the tabs and reader draw their own). */
const pushed = { headerShown: true, headerShadowVisible: false, headerBackButtonDisplayMode: 'minimal' } as const;

export default function RootLayout() {
  useEffect(() => {
    if (!authEnabled) void seedDevData();
    return startOutboxTriggers(retryPendingSaves);
  }, []);

  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const c = Colors[scheme];
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ThemeProvider
        value={{
          ...base,
          colors: { ...base.colors, background: c.background, card: c.background, text: c.text, border: c.border, primary: c.accent },
        }}>
        <StatusBar style="auto" />
        <AuthProvider>
          <QueryClientProvider client={queryClient}>
            <AuthEffects />
            <NarrationHost>
              <RootNavigator />
            </NarrationHost>
            <Toaster />
          </QueryClientProvider>
        </AuthProvider>
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}

/** Welcome pages → sign in → the app. Guards swap the available screens as the state changes. */
function RootNavigator() {
  const { ready: authReady, signedIn } = useAuthState();
  const [fontsLoaded, fontError] = useFonts({ Fraunces_400Regular, Fraunces_600SemiBold, Fraunces_700Bold });
  // A font that fails to load falls back to the system serif rather than holding the app back.
  const ready = authReady && (fontsLoaded || !!fontError);
  const onboarded = usePrefs((s) => s.prefs.onboarded);

  // The splash covers the screens until the session is known (Expo Router's documented pattern).
  useEffect(() => {
    if (ready) void SplashScreen.hideAsync();
  }, [ready]);

  // Hold the screens until fonts are in: text laid out in the fallback face stays clipped to its width after the swap.
  if (!ready) return null;

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={!onboarded}>
        <Stack.Screen name="onboarding" options={{ animation: 'fade' }} />
      </Stack.Protected>

      <Stack.Protected guard={onboarded && !signedIn}>
        <Stack.Screen name="sign-in" options={{ animation: 'fade' }} />
      </Stack.Protected>

      <Stack.Protected guard={onboarded && signedIn}>
        <Stack.Screen name="(tabs)" options={{ title: 'KAMI', animation: 'fade' }} />
        <Stack.Screen name="article/[id]" />
        <Stack.Screen name="shelves/[kind]/[id]" />
        <Stack.Screen name="shelves/add" options={{ presentation: 'modal' }} />
        <Stack.Screen name="shelves/join" options={{ ...pushed, title: '' }} />
        <Stack.Screen name="shelves/shared/[id]" options={{ ...pushed, title: 'Shared shelf' }} />
        <Stack.Screen name="add" options={{ presentation: 'modal' }} />
        <Stack.Screen name="settings/name" options={{ ...pushed, title: 'Display name' }} />
        <Stack.Screen name="settings/avatar" options={{ ...pushed, title: 'Character' }} />
        <Stack.Screen name="settings/reader" options={{ ...pushed, title: 'Reader' }} />
        <Stack.Screen name="settings/licenses" options={{ ...pushed, title: 'Licenses' }} />
        <Stack.Screen name="settings/import" options={{ ...pushed, title: 'Import' }} />
        <Stack.Screen name="settings/duplicates" options={{ ...pushed, title: 'Duplicates' }} />
        <Stack.Screen name="settings/kindle" options={{ ...pushed, title: 'Kindle' }} />
        <Stack.Screen name="settings/delete-library" options={{ ...pushed, title: 'Delete library', presentation: 'modal' }} />
        <Stack.Screen name="settings/delete-account" options={{ ...pushed, title: 'Delete account', presentation: 'modal' }} />
        <Stack.Screen name="sync-issues" options={{ ...pushed, title: 'Sync issues' }} />
        <Stack.Screen name="compass/goal/[id]" options={{ ...pushed, title: 'Goal' }} />
        <Stack.Screen name="compass/quarter/[id]" options={{ ...pushed, title: 'Quarter' }} />
        <Stack.Screen name="compass/year" options={{ ...pushed, title: 'Year' }} />
        <Stack.Screen name="library/organize" options={{ ...pushed, title: 'Folders & tags' }} />
        <Stack.Screen name="collections/index" options={{ ...pushed, title: 'Collections' }} />
        <Stack.Screen name="collections/[id]" options={{ ...pushed, title: '' }} />
        <Stack.Screen name="collections/add" options={{ presentation: 'modal' }} />
        <Stack.Screen name="save" options={{ presentation: 'modal' }} />
        <Stack.Screen name="share" options={{ presentation: 'modal' }} />
      </Stack.Protected>
    </Stack>
  );
}
