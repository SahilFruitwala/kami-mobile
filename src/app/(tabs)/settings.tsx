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
import { Screen } from '@/components/ui';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { useImportBooks } from '@/hooks/use-shelves';
import { parseBookCsv } from '@/lib/goodreads';
import { useCompass, useSetWeekStart } from '@/hooks/use-compass';
import { organizeLibrary, useAiStatus } from '@/hooks/use-ai';
import { useAllowance } from '@/hooks/use-narration';
import { saveLinks, BULK_LIMIT } from '@/lib/library-actions';
import { NARRATION_VOICES, isNarrationVoice } from '@/lib/narration/voices';
import { words } from '@/lib/narration/format';
import { useFailedWrites, useLastSync, usePendingWrites, useStorageStats, useUnfiledCount } from '@/hooks/use-library';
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
    <Screen title="Settings">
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

      <Section title="Reading">
        <Switch label="Offer to resume where I left off" value={prefs.resume} onValueChange={(resume) => setPrefs({ resume })} />
        <SectionFooter>
          <NoteText>When you reopen an article you were part-way through, KAMI returns to your place. Progress stays on this device.</NoteText>
        </SectionFooter>
      </Section>

      <Section title="Organize">
        <LinkRow title="Folders & tags" onPress={() => router.push('/library/organize')} />
        <SectionFooter>
          <NoteText>Rename, merge or remove folders and tags across your whole library.</NoteText>
        </SectionFooter>
      </Section>

      {serverReady ? <AutoOrganizeSection /> : null}
      {serverReady ? <ListeningSection /> : null}

      <Section title="Capture">
        <SectionFooter>
          <NoteText>Share any page to KAMI from Safari or another app, or tap + in the Library to paste a link. For pages that block capture, use Save to KAMI on desktop, then it appears here after a sync.</NoteText>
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
          <ImportLibraryRow />
          <ImportBooksRow />
          <SectionFooter>
            <NoteText>Export is a JSON file with every article, highlight and folder; highlights alone can be exported from the Vault. Import adds the links from a KAMI library file you don’t already have.</NoteText>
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

      <Section title="Help">
        <SectionFooter>
          <NoteText>1. Save. Share a page to KAMI, or paste a link. 2. Read. Articles open as clean text and work offline. 3. Keep. Highlight passages and they gather in the Vault. Find anything from the Library’s search and tags.</NoteText>
        </SectionFooter>
      </Section>

      <Section title="About">
        <InfoRow title="Version" value={Constants.expoConfig?.version ?? '—'} />
        {API_URL ? <InfoRow title="Server" value={API_URL.replace(/^https?:\/\//, '')} /> : null}
        {API_URL ? <ActionRow title="Open KAMI on the web" onPress={() => void WebBrowser.openBrowserAsync(API_URL)} /> : null}
        <ActionRow title="Show welcome tour" onPress={() => setPrefs({ onboarded: false })} />
        <LinkRow title="Open-source licenses" onPress={() => router.push('/settings/licenses')} />
      </Section>
    </GroupedList>
    </Screen>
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

/** Auto-organize with AI: tags and a folder for articles that have neither. Hidden when AI is off. */
function AutoOrganizeSection() {
  const ai = useAiStatus();
  const auto = usePrefs((s) => s.prefs.autoOrganize);
  const { data: waiting } = useUnfiledCount();
  const [left, setLeft] = useState<number | null>(null);
  const [running, setRunning] = useState(false);
  if (!ai.enabled) return null;

  const run = async () => {
    if (running) return;
    setRunning(true);
    try {
      const filed = await organizeLibrary(setLeft);
      showToast(filed ? `Filed ${filed} ${filed === 1 ? 'article' : 'articles'}` : 'Nothing new to file');
    } catch (e) {
      Alert.alert('Could not organize', describeError(e, 'Please try again.'));
    } finally {
      setRunning(false);
      setLeft(null);
    }
  };

  return (
    <Section title="Auto-organize with AI">
      <Switch label="Organize new articles automatically" value={auto} onValueChange={(autoOrganize) => usePrefs.getState().setPrefs({ autoOrganize })} />
      <ActionRow title={running ? (left == null ? 'Organizing…' : `Organizing… ${left} left`) : 'Organize existing articles'} onPress={run} />
      <InfoRow title="Waiting" value={waiting == null ? '…' : `${waiting} untagged & unfiled`} />
      <SectionFooter>
        <NoteText>Adds a few tags and, when one fits, a folder to articles that have neither. Your own tags and folders are never changed.</NoteText>
      </SectionFooter>
    </Section>
  );
}

const ENTRY_LABEL = { grant: 'Added', reserve: 'Narration', release: 'Returned' } as const;

/** Narration voice and allowance (web Settings → Listening). Hidden when narration isn't set up on the server. */
function ListeningSection() {
  const ai = useAiStatus();
  const { data } = useAllowance(ai.narration);
  const voice = usePrefs((s) => s.prefs.narrationVoice);
  if (!ai.narration || !data?.enabled) return null;
  const entries = (data.entries ?? []).slice(0, 5);

  return (
    <Section title="Listening">
      <ControlRow title="Voice">
        <Picker selectedValue={voice} onValueChange={(v) => isNarrationVoice(v) && usePrefs.getState().setPrefs({ narrationVoice: v })}>
          {NARRATION_VOICES.map((v) => (
            <Picker.Item key={v.id} label={`${v.name} · ${v.accent}`} value={v.id} />
          ))}
        </Picker>
      </ControlRow>
      <InfoRow title="Available" value={`${data.available.toLocaleString()} characters · ~${words(data.available).toLocaleString()} words`} />
      {data.reserved > 0 ? <InfoRow title="Held by narrations in progress" value={`${data.reserved.toLocaleString()}`} /> : null}
      {entries.map((e) => (
        <InfoRow
          key={e.id}
          title={`${ENTRY_LABEL[e.kind]}${e.note ? `, ${e.note}` : ''}`}
          value={`${e.chars > 0 ? '+' : '−'}${Math.abs(e.chars).toLocaleString()}`}
        />
      ))}
      <SectionFooter>
        <NoteText>
          {data.available <= 0 && !entries.length
            ? "You don't have narration allowance yet. Ask whoever runs this KAMI to add some."
            : 'Each narration spends characters from your allowance, about one for every letter read. The voice applies to audio you create from now on.'}
        </NoteText>
      </SectionFooter>
    </Section>
  );
}

/** Add the links from a KAMI library JSON export that aren't in the library yet. */
function ImportLibraryRow() {
  const [busy, setBusy] = useState(false);
  const run = async () => {
    if (busy) return;
    try {
      const picked = await DocumentPicker.getDocumentAsync({ type: ['application/json', 'text/plain', '*/*'], copyToCacheDirectory: true });
      const asset = picked.canceled ? null : picked.assets[0];
      if (!asset) return;
      setBusy(true);
      const parsed = JSON.parse(await new File(asset.uri).text()) as { library?: { url?: unknown }[] };
      if (!Array.isArray(parsed?.library)) throw new Error('That JSON is not a KAMI library export.');
      const urls = [...new Set(parsed.library.map((r) => r?.url).filter((u): u is string => typeof u === 'string' && /^https?:\/\//.test(u)))];
      if (!urls.length) return Alert.alert('Nothing to import', 'No article links found in that file.');
      let saved = 0;
      let skipped = 0;
      let failed = 0;
      for (let i = 0; i < urls.length; i += BULK_LIMIT) {
        const r = await saveLinks(urls.slice(i, i + BULK_LIMIT));
        saved += r.saved;
        skipped += r.skipped;
        failed += r.failed.length;
      }
      showToast(`Imported ${saved} ${saved === 1 ? 'article' : 'articles'}${skipped ? ` (${skipped} already saved)` : ''}${failed ? `, ${failed} failed` : ''}`);
    } catch (e) {
      Alert.alert('Import failed', describeError(e, 'Could not read that file.'));
    } finally {
      setBusy(false);
    }
  };
  return <ActionRow title={busy ? 'Importing…' : 'Import library (JSON)'} onPress={run} />;
}
