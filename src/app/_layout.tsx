import '@/global.css';

import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  useFonts as useInterFonts,
} from '@expo-google-fonts/inter';
import {
  Newsreader_400Regular,
  Newsreader_400Regular_Italic,
  Newsreader_500Medium,
  useFonts as useNewsreaderFonts,
} from '@expo-google-fonts/newsreader';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { QueryClientProvider } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useColorScheme } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { Toaster } from '@/components/toast';
import { Colors, Type } from '@/constants/theme';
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
const pushed = {
  headerShown: true,
  headerShadowVisible: false,
  headerBackButtonDisplayMode: 'minimal',
  headerTitleStyle: { fontFamily: Type.display, fontSize: 20 },
} as const;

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
          fonts: {
            ...base.fonts,
            regular: { fontFamily: Type.sans, fontWeight: '400' },
            medium: { fontFamily: Type.sansMedium, fontWeight: '400' },
            bold: { fontFamily: Type.sansSemiBold, fontWeight: '400' },
            heavy: { fontFamily: Type.sansBold, fontWeight: '400' },
          },
        }}>
        <StatusBar style="auto" />
        <AuthProvider>
          <QueryClientProvider client={queryClient}>
            <AuthEffects />
            <RootNavigator />
            <Toaster />
          </QueryClientProvider>
        </AuthProvider>
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}

/** Welcome pages → sign in → the app. Guards swap the available screens as the state changes. */
function RootNavigator() {
  const { ready, signedIn } = useAuthState();
  const onboarded = usePrefs((s) => s.prefs.onboarded);
  // The Gloss faces ship with the app; a load error falls back to system fonts rather than blocking.
  const [newsreader, newsreaderError] = useNewsreaderFonts({ Newsreader_400Regular, Newsreader_400Regular_Italic, Newsreader_500Medium });
  const [inter, interError] = useInterFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold });
  const fontsReady = (newsreader || !!newsreaderError) && (inter || !!interError);

  // The splash covers the screens until the session is known (Expo Router's documented pattern).
  useEffect(() => {
    if (ready && fontsReady) void SplashScreen.hideAsync();
  }, [ready, fontsReady]);

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={!onboarded}>
        <Stack.Screen name="onboarding" options={{ animation: 'fade' }} />
      </Stack.Protected>

      <Stack.Protected guard={onboarded && !signedIn}>
        <Stack.Screen name="sign-in" options={{ animation: 'fade' }} />
      </Stack.Protected>

      <Stack.Protected guard={onboarded && signedIn}>
        <Stack.Screen name="(tabs)" options={{ animation: 'fade' }} />
        <Stack.Screen name="article/[id]" />
        <Stack.Screen name="shelves/[kind]/[id]" />
        <Stack.Screen name="shelves/add" options={{ presentation: 'modal' }} />
        <Stack.Screen name="add" options={{ presentation: 'modal' }} />
        <Stack.Screen name="settings/index" options={{ ...pushed, title: 'Settings' }} />
        <Stack.Screen name="settings/reader" options={{ ...pushed, title: 'Reader' }} />
        <Stack.Screen name="settings/licenses" options={{ ...pushed, title: 'Licenses' }} />
        <Stack.Screen name="settings/delete-library" options={{ ...pushed, title: 'Delete library', presentation: 'modal' }} />
        <Stack.Screen name="sync-issues" options={{ ...pushed, title: 'Sync issues' }} />
        <Stack.Screen name="trips/index" options={{ ...pushed, title: 'Trips' }} />
        <Stack.Screen name="trips/[id]/index" options={{ ...pushed, title: 'Trip' }} />
        <Stack.Screen name="trips/[id]/chat" options={{ ...pushed, title: 'Trip agent' }} />
        <Stack.Screen name="extracts/index" options={{ ...pushed, title: 'Extracts' }} />
        <Stack.Screen name="extracts/[id]" options={{ ...pushed, title: 'Extract' }} />
        <Stack.Screen name="library/organize" options={{ ...pushed, title: 'Folders & tags' }} />
        <Stack.Screen name="feeds/manage" options={{ ...pushed, title: 'Manage feeds' }} />
        <Stack.Screen name="ai/article/[id]" options={{ ...pushed, title: 'Gist' }} />
        <Stack.Screen name="ai/ask" options={{ ...pushed, title: 'Ask your library' }} />
        <Stack.Screen name="ai/recap" options={{ ...pushed, title: 'Your week in reading' }} />
        <Stack.Screen name="ai/vault" options={{ ...pushed, title: 'Patterns' }} />
        <Stack.Screen name="ai/digest" options={{ ...pushed, title: 'Digest' }} />
        <Stack.Screen name="save" options={{ presentation: 'modal' }} />
        <Stack.Screen name="share" options={{ presentation: 'modal' }} />
      </Stack.Protected>
    </Stack>
  );
}
