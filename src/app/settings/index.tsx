import { useAuth } from '@clerk/expo';
import { Picker, Switch } from '@expo/ui';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { Alert } from 'react-native';

import { AccountRows } from '@/components/account-rows';
import { ActionRow, ControlRow, GroupedList, InfoRow, LinkRow, NoteText, Section, SectionFooter } from '@/components/grouped-list';
import { showToast } from '@/components/toast';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { useImportBooks } from '@/hooks/use-shelves';
import { parseBookCsv } from '@/lib/goodreads';
import { useCompass, useSetWeekStart } from '@/hooks/use-compass';
import { useFailedWrites, useLastSync, usePendingWrites, useStorageStats } from '@/hooks/use-library';
import { API_URL } from '@/lib/api/client';
import { describeError } from '@/lib/api/errors';
import { authEnabled } from '@/lib/auth/provider';
import { exportLibrary } from '@/lib/export';
import { usePrefs, type ThemePref } from '@/lib/prefs';
import { serverReady } from '@/lib/server-ready';
import { clearImageCache, imageCacheSize } from '@/lib/reader-images';
import { redownloadLibrary, syncNow } from '@/lib/sync/bootstrap';
import { capitalize, timeAgo } from '@/lib/format';

const THEMES: { value: ThemePref; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

function formatBytes(chars: number) {
  // Bodies are mostly ASCII HTML, so characters ≈ bytes.
  if (chars === 0) return '0 KB';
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
          value={`${capitalize(prefs.paper)} · ${prefs.fontSize} pt`}
          onPress={() => router.push('/settings/reader')}
        />
      </Section>

      <Section title="Saving">
        <Switch
          label="Offer copied links"
          value={prefs.detectClipboard}
          onValueChange={(detectClipboard) => setPrefs({ detectClipboard })}
        />
        <ControlRow title="Shared links">
          <Picker selectedValue={prefs.afterShare} onValueChange={(afterShare) => setPrefs({ afterShare })}>
            <Picker.Item label="Open article" value="open" />
            <Picker.Item label="Save quietly" value="library" />
          </Picker>
        </ControlRow>
        <SectionFooter>
          <NoteText>KAMI offers the link on your clipboard when you save. A link shared from another app opens straight away, or is saved quietly to your library.</NoteText>
        </SectionFooter>
      </Section>

      <Section title="Sync & storage">
        {serverReady ? <SyncRows /> : null}
        <InfoRow
          title="On this device"
          value={stats ? `${stats.items} article${stats.items === 1 ? '' : 's'} · ${formatBytes(stats.bodyChars)}` : '…'}
        />
        <Switch label="Save images for offline" value={prefs.offlineImages} onValueChange={(offlineImages) => setPrefs({ offlineImages })} />
        <ImageCacheRows />
        {serverReady ? <RedownloadRow /> : null}
        <SectionFooter>
          <NoteText>With offline images on, pictures in articles you save or open are kept on this device.</NoteText>
        </SectionFooter>
      </Section>

      {serverReady ? <CompassSection /> : null}

      {serverReady ? (
        <Section title="Data">
          <ExportRow />
          <ImportBooksRow />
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
        <LinkRow title="Open-source licenses" onPress={() => router.push('/settings/licenses')} />
      </Section>
    </GroupedList>
  );
}

/** Compass: the week starts on Monday or Sunday (saved on the account, shared with the web app). */
function CompassSection() {
  const { data } = useCompass();
  const setWeekStart = useSetWeekStart();
  if (!data) return null;
  return (
    <Section title="Compass">
      <ControlRow title="Week starts on">
        <Picker selectedValue={String(data.weekStart)} onValueChange={(v) => setWeekStart.mutate(v === '0' ? 0 : 1)}>
          <Picker.Item label="Sunday" value="0" />
          <Picker.Item label="Monday" value="1" />
        </Picker>
      </ControlRow>
    </Section>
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
            Alert.alert('Download stopped', `${describeError(e, 'Network error').replace(/\.$/, '')}. The rest will arrive on the next sync.`);
          } finally {
            setBusy(false);
          }
        },
      },
    ]);
  };

  return <ActionRow title={busy ? 'Downloading…' : 'Re-download library'} onPress={start} />;
}

/** Space the saved article images take, and a way to free it. */
function ImageCacheRows() {
  const [size, setSize] = useState(() => imageCacheSize());
  const clear = () =>
    Alert.alert('Clear saved images?', 'Articles stay readable; their pictures download again when you open them online.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Clear',
        style: 'destructive',
        onPress: () => {
          clearImageCache();
          setSize(imageCacheSize());
          showToast('Saved images cleared');
        },
      },
    ]);
  return (
    <>
      <InfoRow title="Saved images" value={formatBytes(size)} />
      {size > 0 ? <ActionRow title="Clear saved images" onPress={clear} /> : null}
    </>
  );
}

/** Bulk-add books from a Goodreads or StoryGraph CSV export. */
function ImportBooksRow() {
  const importBooks = useImportBooks();
  const run = async () => {
    if (importBooks.isPending) return;
    try {
      const picked = await DocumentPicker.getDocumentAsync({ type: ['text/csv', 'text/comma-separated-values', 'text/plain', '*/*'], copyToCacheDirectory: true });
      const asset = picked.canceled ? null : picked.assets[0];
      if (!asset) return;
      const { source, books } = parseBookCsv(await new File(asset.uri).text());
      const from = source === 'storygraph' ? 'StoryGraph' : 'Goodreads';
      if (!books.length) return Alert.alert('Nothing to import', `No books found in that ${from} export.`);
      const { imported, skipped } = await importBooks.mutateAsync({ source, books });
      showToast(`Shelved ${imported} ${imported === 1 ? 'book' : 'books'} from ${from}${skipped ? ` (${skipped} already on your shelf)` : ''}`);
    } catch (e) {
      Alert.alert('Import failed', describeError(e, 'Could not read that file.'));
    }
  };
  return <ActionRow title={importBooks.isPending ? 'Importing books…' : 'Import books (Goodreads / StoryGraph CSV)'} onPress={run} />;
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
