import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { QueryClientProvider } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useColorScheme } from 'react-native';

import { Colors } from '@/constants/theme';
import { AuthGate } from '@/lib/auth/gate';
import { AuthProvider, authEnabled } from '@/lib/auth/provider';
import { seedDevData } from '@/lib/dev-seed';
import { queryClient } from '@/lib/query-client';
import { startOutboxTriggers } from '@/lib/sync/outbox-runner';

/** Pushed screens with a native header (the tabs and reader draw their own). */
const pushed = { headerShown: true, headerShadowVisible: false, headerBackButtonDisplayMode: 'minimal' } as const;

export default function RootLayout() {
  useEffect(() => {
    if (!authEnabled) void seedDevData();
    return startOutboxTriggers();
  }, []);

  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const c = Colors[scheme];
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  return (
    <ThemeProvider
      value={{
        ...base,
        colors: { ...base.colors, background: c.background, card: c.background, text: c.text, border: c.border, primary: c.accent },
      }}>
      <StatusBar style="auto" />
      <AuthProvider>
        <AuthGate>
          <QueryClientProvider client={queryClient}>
          <Stack screenOptions={{ headerShown: false }}>
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="article/[id]" />
            <Stack.Screen name="shelves/[kind]/[id]" />
            <Stack.Screen name="add" options={{ presentation: 'modal' }} />
            <Stack.Screen name="settings/index" options={{ ...pushed, title: 'Settings' }} />
            <Stack.Screen name="settings/reader" options={{ ...pushed, title: 'Reader' }} />
            <Stack.Screen name="settings/delete-library" options={{ ...pushed, title: 'Delete library', presentation: 'modal' }} />
            <Stack.Screen name="sync-issues" options={{ ...pushed, title: 'Sync issues' }} />
          </Stack>
          </QueryClientProvider>
        </AuthGate>
      </AuthProvider>
    </ThemeProvider>
  );
}
