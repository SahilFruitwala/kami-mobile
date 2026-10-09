import { useAuth } from '@clerk/expo';
import { Picker, Switch } from '@expo/ui';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { Alert } from 'react-native';

import { ActionRow, ControlRow, GroupedList, InfoRow, LinkRow, NoteText, Section, SectionFooter } from '@/components/grouped-list';
import { timeAgo } from '@/components/ui';
import { paperLabel } from '@/constants/theme';
import { useFailedWrites, useLastSync, usePendingWrites, useStorageStats } from '@/hooks/use-library';
import { API_URL } from '@/lib/api/client';
import { AccountRows } from '@/lib/auth/account';
import { authEnabled } from '@/lib/auth/provider';
import { exportLibrary } from '@/lib/export';
import { usePrefs, type ThemePref } from '@/lib/prefs';
import { serverReady } from '@/lib/server-ready';
import { redownloadLibrary, syncNow } from '@/lib/sync/bootstrap';
import { describeError } from '@/lib/api/errors';

const THEMES: { value: ThemePref; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

function formatBytes(chars: number) {
  // Bodies are mostly ASCII HTML, so characters ≈ bytes.
  if (chars < 1024 * 1024) return `${Math.max(1, Math.round(chars / 1024))} KB`;
  return `${(chars / (1024 * 1024)).toFixed(1)} MB`;
}

export default function SettingsScreen() {
  const prefs = usePrefs((s) => s.prefs);
  const { setPrefs } = usePrefs.getState();
  const { data: stats } = useStorageStats();

  return (
    <GroupedList>
      <Section title="Account">
        {authEnabled ? <AccountRows /> : <InfoRow title="Account" value="Not configured" />}
        {authEnabled ? null : (
          <SectionFooter>
            <NoteText>This build has no sign-in key, so your library lives on this device only.</NoteText>
          </SectionFooter>
        )}
      </Section>

      <Section title="Appearance">
        <ControlRow title="Theme">
          <Picker selectedValue={prefs.theme} onValueChange={(theme) => setPrefs({ theme })}>
            {THEMES.map((t) => (
              <Picker.Item key={t.value} label={t.label} value={t.value} />
            ))}
          </Picker>
        </ControlRow>
        <LinkRow
          title="Reader"
          value={`${paperLabel(prefs.paper)} · ${prefs.fontSize} pt`}
          onPress={() => router.push('/settings/reader')}
        />
      </Section>

      <Section title="Saving">
        <Switch
          label="Offer copied links"
          value={prefs.detectClipboard}
          onValueChange={(detectClipboard) => setPrefs({ detectClipboard })}
        />
        <SectionFooter>
          <NoteText>When you save a link, KAMI fills in a URL from the clipboard.</NoteText>
        </SectionFooter>
      </Section>

      <Section title="Sync & storage">
        {serverReady ? <SyncRows /> : null}
        <InfoRow
          title="On this device"
          value={stats ? `${stats.items} article${stats.items === 1 ? '' : 's'} · ${formatBytes(stats.bodyChars)}` : '…'}
        />
        {serverReady ? <RedownloadRow /> : null}
      </Section>

      {serverReady ? (
        <Section title="Data">
          <ExportRow />
          <SectionFooter>
            <NoteText>A JSON file with every article, highlight and folder. Highlights alone can be exported from the Vault.</NoteText>
          </SectionFooter>
        </Section>
      ) : null}

      {serverReady ? (
        <Section title="Danger zone">
          <ActionRow title="Delete all library data" danger onPress={() => router.push('/settings/delete-library')} />
          <SectionFooter>
            <NoteText>Removes every article, highlight and folder from your account on all devices.</NoteText>
          </SectionFooter>
        </Section>
      ) : null}

      <Section title="About">
        <InfoRow title="Version" value={Constants.expoConfig?.version ?? '—'} />
        {API_URL ? <InfoRow title="Server" value={API_URL.replace(/^https?:\/\//, '')} /> : null}
        {API_URL ? <ActionRow title="Open KAMI on the web" onPress={() => void WebBrowser.openBrowserAsync(API_URL)} /> : null}
        <ActionRow title="Show welcome tour" onPress={() => setPrefs({ onboarded: false })} />
      </Section>
    </GroupedList>
  );
}

/** Last sync time, a manual sync, and a way into failed writes. Rendered only with a server and account. */
function SyncRows() {
  const { userId } = useAuth();
  const { data: last } = useLastSync();
  const { data: pending } = usePendingWrites();
  const { data: failed } = useFailedWrites();
  const [busy, setBusy] = useState(false);

  const run = async () => {
    if (!userId || busy) return;
    setBusy(true);
    try {
      await syncNow(userId);
    } catch (e) {
      Alert.alert('Could not sync', describeError(e, 'Check your connection and try again.'));
    } finally {
      setBusy(false);
    }
  };

  const issues = failed?.length ?? 0;
  return (
    <>
      <InfoRow title="Last synced" value={last ? (timeAgo(last) === 'now' ? 'Just now' : `${timeAgo(last)} ago`) : 'Never'} />
      <ActionRow title={busy ? 'Syncing…' : 'Sync now'} onPress={run} />
      <LinkRow
        title="Sync issues"
        value={issues ? `${issues} failed` : pending ? `${pending} waiting` : 'None'}
        onPress={() => router.push('/sync-issues')}
      />
    </>
  );
}

function RedownloadRow() {
  const { userId } = useAuth();
  const { data: pending } = usePendingWrites();
  const { data: failed } = useFailedWrites();
  const [busy, setBusy] = useState(false);

  const start = () => {
    if (!userId || busy) return;
    const unsent = (pending ?? 0) + (failed?.length ?? 0);
    if (unsent) {
      return Alert.alert(
        'Changes not synced yet',
        `${unsent} change${unsent === 1 ? '' : 's'} on this device would be lost. Sync or resolve them under Sync issues first.`,
      );
    }
    Alert.alert('Re-download your library?', 'Clears the copy on this device and downloads it again from your account.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Re-download',
        style: 'destructive',
        onPress: async () => {
          setBusy(true);
          try {
            await redownloadLibrary(userId);
          } catch (e) {
            Alert.alert('Download stopped', `${describeError(e, 'Network error')}. The rest will arrive on the next sync.`);
          } finally {
            setBusy(false);
          }
        },
      },
    ]);
  };

  return <ActionRow title={busy ? 'Downloading…' : 'Re-download library'} onPress={start} />;
}

function ExportRow() {
  const [busy, setBusy] = useState(false);
  const run = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await exportLibrary();
    } catch (e) {
      Alert.alert('Export failed', describeError(e, 'Please try again.'));
    } finally {
      setBusy(false);
    }
  };
  return <ActionRow title={busy ? 'Preparing export…' : 'Export library'} onPress={run} />;
}
