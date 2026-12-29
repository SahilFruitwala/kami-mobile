import Ionicons from '@expo/vector-icons/Ionicons';
import { useHostedAuth } from '@clerk/expo/hosted-auth';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BrandMark } from '@/components/brand';
import { ThemedText } from '@/components/themed-text';
import { Button, type IconName } from '@/components/ui';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { API_URL } from '@/lib/api/client';
import { describeError } from '@/lib/api/errors';
import { openPrivacy } from '@/lib/site-pages';
import { usePrefs } from '@/lib/prefs';

const POINTS: { icon: IconName; text: string }[] = [
  { icon: 'sync-outline', text: 'Your library, tags and highlights stay in sync with KAMI on the web.' },
  { icon: 'cloud-offline-outline', text: 'Everything you save is readable offline.' },
  { icon: 'lock-closed-outline', text: 'Private to your account — no ads, no tracking.' },
];

/**
 * Sign in / sign up with the existing KAMI (Clerk) account. Uses Clerk's hosted pages in an in-app
 * browser, so every method the account allows (email code, password, Google, Apple…) just works.
 */
export default function SignInScreen() {
  const theme = useTheme();
  const { startHostedAuth } = useHostedAuth();
  const [busy, setBusy] = useState<'sign-in' | 'sign-up' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const go = async (mode: 'sign-in' | 'sign-up') => {
    setBusy(mode);
    setError(null);
    try {
      await startHostedAuth({ mode });
      // Success flips the session; the root layout routes into the app.
    } catch (e) {
      setError(describeError(e, 'Could not sign in. Please try again.'));
    } finally {
      setBusy(null);
    }
  };

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: theme.background }]}>
      <View style={styles.page}>
        <BrandMark />

        <View style={styles.middle}>
          <ThemedText type="title">Sign in to KAMI</ThemedText>
          <ThemedText themeColor="textSecondary">Use the same account as KAMI on the web, or create one in a minute.</ThemedText>
          <View style={styles.points}>
            {POINTS.map((p) => (
              <View key={p.icon} style={styles.point}>
                <Ionicons name={p.icon} size={20} color={theme.accent} />
                <ThemedText type="small" style={styles.flex}>
                  {p.text}
                </ThemedText>
              </View>
            ))}
          </View>
        </View>

        <View style={styles.actions}>
          {error ? (
            <ThemedText type="small" selectable themeColor="danger" accessibilityLiveRegion="polite">
              {error}
            </ThemedText>
          ) : null}
          {API_URL ? null : (
            <ThemedText type="small" themeColor="textSecondary">
              EXPO_PUBLIC_API_URL is not set, so nothing will sync after you sign in.
            </ThemedText>
          )}
          <Button label={busy === 'sign-in' ? 'Opening…' : 'Sign in'} icon="log-in-outline" onPress={() => go('sign-in')} disabled={busy !== null} />
          <Button label={busy === 'sign-up' ? 'Opening…' : 'Create an account'} kind="plain" onPress={() => go('sign-up')} disabled={busy !== null} />
          <Pressable
            accessibilityRole="button"
            hitSlop={8}
            onPress={() => usePrefs.getState().setPrefs({ onboarded: false })}
            style={styles.tour}>
            <ThemedText type="small" themeColor="textSecondary">
              What is KAMI?
            </ThemedText>
          </Pressable>
          {API_URL ? (
            <Pressable accessibilityRole="link" hitSlop={8} onPress={openPrivacy} style={styles.tour}>
              <ThemedText type="small" themeColor="textSecondary">
                Privacy policy
              </ThemedText>
            </Pressable>
          ) : null}
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  page: {
    flex: 1,
    width: '100%',
    maxWidth: MaxContentWidth / 1.4,
    alignSelf: 'center',
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.three,
  },
  middle: { flex: 1, justifyContent: 'center', gap: Spacing.three },
  points: { gap: Spacing.three, marginTop: Spacing.three },
  point: { flexDirection: 'row', gap: Spacing.three, alignItems: 'flex-start' },
  actions: { gap: Spacing.two },
  tour: { alignSelf: 'center', paddingVertical: Spacing.two },
});
