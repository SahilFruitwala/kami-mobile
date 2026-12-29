import { useAuth } from '@clerk/expo';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert } from 'react-native';

import { ActionRow, LinkRow, NoteText, Section, SectionFooter } from '@/components/grouped-list';
import { showToast } from '@/components/toast';
import { useDuplicateCount } from '@/hooks/use-duplicates';
import { useImportBooks } from '@/hooks/use-shelves';
import { describeError } from '@/lib/api/errors';
import { exportLibrary, exportOpml, exportVaultCsv } from '@/lib/export';
import { plural } from '@/lib/format';
import { parseBookCsv } from '@/lib/goodreads';
import { importLibraryFile, type ImportTotals } from '@/lib/library-import';

/**
 * Settings → Data. A function to call, not a component to mount: the list only lays out `Section`
 * elements it is given directly (see grouped-list.tsx). Add new importers as rows here.
 */
export function dataSection() {
  return (
    <Section title="Data">
      <DuplicatesRow />
      <ExportRow title="Export library (JSON)" run={exportLibrary} />
      <ExportRow title="Export links (OPML)" run={exportOpml} />
      <ExportRow title="Export highlights (CSV)" run={shareHighlights} />
      <ImportLibraryRow />
      <ImportBooksRow />
      <SectionFooter>
        <NoteText>JSON holds every article, highlight and folder, and can be imported again. OPML is the links, for RSS readers. Imports only add what you don’t have yet; articles already in your library are not changed.</NoteText>
      </SectionFooter>
    </Section>
  );
}

function DuplicatesRow() {
  const { data: groups } = useDuplicateCount();
  return <LinkRow title="Possible duplicates" value={groups == null ? '…' : groups ? String(groups) : 'None'} onPress={() => router.push('/settings/duplicates')} />;
}

async function shareHighlights() {
  if (!(await exportVaultCsv())) showToast('No highlights to export yet');
}

function ExportRow({ title, run }: { title: string; run: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const start = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await run();
    } catch (e) {
      Alert.alert('Export failed', describeError(e, 'Please try again.'));
    } finally {
      setBusy(false);
    }
  };
  return <ActionRow title={busy ? 'Preparing export…' : title} onPress={start} />;
}

/** Let the user pick a file; null when they cancel. Any type is offered, because many file apps mislabel exports. */
async function pickFile(types: string[]) {
  const picked = await DocumentPicker.getDocumentAsync({ type: [...types, '*/*'], copyToCacheDirectory: true });
  return picked.canceled ? null : picked.assets[0];
}

function reportImport({ added, skipped, failed, notes, stopped }: ImportTotals) {
  const summary = `Imported ${plural(added, 'article')} (${skipped} already in your library${failed ? `, ${failed} failed` : ''})`;
  if (!failed && !notes.length && !stopped) return showToast(summary);
  const more = [...notes, ...(stopped ? [`${stopped.replace(/\.$/, '')}. Import the same file again to carry on.`] : [])];
  Alert.alert(stopped ? 'Import stopped early' : 'Import finished', [`${summary}.`, ...more].join('\n\n'));
}

/** Restore a KAMI library JSON export, or add the links from an OPML file. */
function ImportLibraryRow() {
  const { userId } = useAuth();
  const [busy, setBusy] = useState<string | null>(null);
  const run = async () => {
    if (busy || !userId) return;
    try {
      const asset = await pickFile(['application/json', 'text/xml', 'text/x-opml', 'text/plain']);
      if (!asset) return;
      setBusy('Reading file…');
      const contents = await new File(asset.uri).text();
      reportImport(await importLibraryFile(asset.name, contents, userId, (done, total) => setBusy(`Importing… ${done} of ${total}`)));
    } catch (e) {
      Alert.alert('Import failed', describeError(e, 'Could not read that file.'));
    } finally {
      setBusy(null);
    }
  };
  return <ActionRow title={busy ?? 'Import library (JSON or OPML)'} onPress={run} />;
}

/** Bulk-add books from a Goodreads or StoryGraph CSV export. */
function ImportBooksRow() {
  const importBooks = useImportBooks();
  const run = async () => {
    if (importBooks.isPending) return;
    try {
      const asset = await pickFile(['text/csv', 'text/comma-separated-values', 'text/plain']);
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
