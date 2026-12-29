import { router } from 'expo-router';
import { useState } from 'react';
import { Alert } from 'react-native';

import { ActionRow, LinkRow, NoteText, Section, SectionFooter } from '@/components/grouped-list';
import { showToast } from '@/components/toast';
import { useDuplicateCount } from '@/hooks/use-duplicates';
import { describeError } from '@/lib/api/errors';
import { exportLibrary, exportOpml, exportVaultCsv } from '@/lib/export';

/**
 * Settings → Data. A function to call, not a component to mount: the list only lays out `Section`
 * elements it is given directly (see grouped-list.tsx). Importers are rows on the import screen.
 */
export function dataSection() {
  return (
    <Section title="Data">
      <DuplicatesRow />
      <ExportRow title="Export library (JSON)" run={exportLibrary} />
      <ExportRow title="Export links (OPML)" run={exportOpml} />
      <ExportRow title="Export highlights (CSV)" run={shareHighlights} />
      <LinkRow title="Import" detail="From Pocket, Letterboxd, Goodreads and more" onPress={() => router.push('/settings/import')} />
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
