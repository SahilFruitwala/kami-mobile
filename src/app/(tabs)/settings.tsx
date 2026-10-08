import { Alert, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Chip, Screen } from '@/components/ui';
import { Papers, Spacing, type PaperTone } from '@/constants/theme';
import { AccountSection } from '@/lib/auth/account';
import { authEnabled } from '@/lib/auth/provider';
import { useStore, type ThemePref } from '@/lib/store';

export default function SettingsScreen() {
  const prefs = useStore((s) => s.prefs);
  const { setPrefs, resetData } = useStore.getState();

  return (
    <Screen title="Settings" scroll>
      <Section title="Appearance">
        <View style={styles.wrap}>
          {(['system', 'light', 'dark'] as ThemePref[]).map((t) => (
            <Chip key={t} label={t[0].toUpperCase() + t.slice(1)} selected={prefs.theme === t} onPress={() => setPrefs({ theme: t })} />
          ))}
        </View>
      </Section>
      <Section title="Reader defaults">
        <View style={styles.wrap}>
          {(Object.keys(Papers) as PaperTone[]).map((p) => (
            <Chip key={p} label={p[0].toUpperCase() + p.slice(1)} selected={prefs.paper === p} onPress={() => setPrefs({ paper: p })} />
          ))}
        </View>
        <View style={styles.wrap}>
          <Chip label="Serif" selected={prefs.serif} onPress={() => setPrefs({ serif: true })} />
          <Chip label="Sans" selected={!prefs.serif} onPress={() => setPrefs({ serif: false })} />
          <Chip label="A−" onPress={() => setPrefs({ fontSize: Math.max(14, prefs.fontSize - 1) })} />
          <ThemedText>{prefs.fontSize}pt</ThemedText>
          <Chip label="A+" onPress={() => setPrefs({ fontSize: Math.min(30, prefs.fontSize + 1) })} />
        </View>
      </Section>
      <Section title="Account">
        {authEnabled ? (
          <AccountSection />
        ) : (
          <ThemedText type="small" themeColor="textSecondary">
            Sign-in is not configured in this build (no EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY). Data is stored on this device only.
          </ThemedText>
        )}
      </Section>
      <Section title="Data">
        <Button
          label="Reset demo data"
          kind="danger"
          onPress={() =>
            Alert.alert('Reset all local data?', 'Restores the sample library and removes your changes.', [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Reset', style: 'destructive', onPress: resetData },
            ])
          }
        />
      </Section>
    </Screen>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <ThemedText type="caption" themeColor="textSecondary" style={styles.sectionTitle}>
        {title}
      </ThemedText>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: Spacing.two },
  sectionTitle: { textTransform: 'uppercase' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.two },
});
