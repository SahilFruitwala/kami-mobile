import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { useColorScheme } from 'react-native';

import { Colors } from '@/constants/theme';
import { seedDevData } from '@/lib/dev-seed';
import { startOutboxTriggers } from '@/lib/sync/outbox-runner';

export default function RootLayout() {
  useEffect(() => {
    void seedDevData();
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
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="article/[id]" />
        <Stack.Screen name="shelves/[kind]/[id]" />
        <Stack.Screen name="add" options={{ presentation: 'modal' }} />
      </Stack>
    </ThemeProvider>
  );
}
