import { useAuth } from '@clerk/expo';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as DocumentPicker from 'expo-document-picker';
import { useEffect } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { RequireServer } from '@/components/require-server';
import { ThemedText } from '@/components/themed-text';
import { Button, ProgressBar } from '@/components/ui';
import { MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { describeError } from '@/lib/api/errors';
import {
  dismissImport,
  importBooks,
  importLetterboxd,
  importLibrary,
  importReadLater,
  useImportJob,
  watchImport,
  type PickedFile,
} from '@/lib/import/job';
import type { Preview, Summary, Unmatched } from '@/lib/import/summary';
import { plural } from '@/lib/format';

type Source = {
  name: string;
  /** How to get the file, as the web words it. */
  how: string;
  types: string[];
  run: (file: PickedFile, userId: string) => Promise<void>;
};

const CSV = ['text/csv', 'text/comma-separated-values', 'text/plain'];
const ZIP = ['application/zip', 'application/x-zip-compressed'];

const GROUPS: { title: string; note: string; sources: Source[] }[] = [
  {
    title: 'Read-later apps',
    note: 'Imported links keep their tags, folders and save dates; Matter zips bring offline text and highlights. Private Instapaper saves have no address and are skipped.',
    sources: [
      {
        name: 'Pocket',
        how: 'The CSV (or older ril_export.html) from its Export page. Pocket has shut down, so use the file you saved while it was open.',
        types: [...CSV, 'text/html', ...ZIP],
        run: importReadLater,
      },
      { name: 'Instapaper', how: 'Settings → Export → Download .csv.', types: CSV, run: importReadLater },
      { name: 'Matter', how: 'Settings → Export, then pick the zip (or _matter_history.csv).', types: [...ZIP, ...CSV], run: importReadLater },
      { name: 'Omnivore', how: 'The export zip or a metadata_*.json.', types: [...ZIP, 'application/json'], run: importReadLater },
    ],
  },
  {
    title: 'Films and books',
    note: 'Letterboxd titles TMDB can’t place are reported, not imported. Films and books already on your shelves are left as they are.',
    sources: [
      {
        name: 'Letterboxd',
        how: 'Settings → Data → Export your data, then pick the zip (ratings, watched and watchlist).',
        types: [...ZIP, ...CSV],
        run: importLetterboxd,
      },
      { name: 'Goodreads', how: 'My Books → Import and export → Export library.', types: CSV, run: importBooks },
      { name: 'StoryGraph', how: 'Manage Account → Export StoryGraph Library.', types: CSV, run: importBooks },
    ],
  },
  {
    title: 'KAMI and RSS readers',
    note: 'Goodreads, StoryGraph, KAMI library and OPML files are imported as soon as you pick them. The others show what they would add first.',
    sources: [
      {
        name: 'KAMI library (JSON)',
        how: 'A library exported from KAMI, with its text, highlights, folders and collections.',
        types: ['application/json', 'text/plain'],
        run: importLibrary,
      },
      { name: 'OPML', how: 'The links from an OPML file. Articles already in your library are not changed.', types: ['text/xml', 'text/x-opml', 'text/plain'], run: importLibrary },
    ],
  },
];

/** Settings → Data → Import: every importer in one place. The import itself lives in `lib/import/job.ts`. */
export default function ImportScreen() {
  return (
    <RequireServer what="Imports">
      <ImportContent />
    </RequireServer>
  );
}

function ImportContent() {
  const theme = useTheme();
  const { userId } = useAuth();
  const job = useImportJob();
  const current = job.userId === userId ? job.current : null;

  useEffect(() => watchImport(), []);

  const pick = async (source: Source) => {
    if (!userId) return;
    try {
      // Any type is offered, because many file apps mislabel exports.
      const picked = await DocumentPicker.getDocumentAsync({ type: [...source.types, '*/*'], copyToCacheDirectory: true });
      if (!picked.canceled) await source.run(picked.assets[0], userId);
    } catch (e) {
      Alert.alert('Import failed', describeError(e, 'Could not open that file.'));
    }
  };

  return (
    <ScrollView
      style={{ backgroundColor: theme.background }}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={styles.content}>
      {current?.step === 'working' ? (
        <Card>
          <View accessible accessibilityRole="progressbar" accessibilityLiveRegion="polite" style={styles.stack}>
            <ThemedText type="smallBold">{current.label}</ThemedText>
            {current.total ? (
              <>
                <ProgressBar value={(current.done ?? 0) / current.total} />
                <ThemedText type="caption" themeColor="textSecondary">
                  {current.done ?? 0} of {current.total}
                </ThemedText>
              </>
            ) : null}
          </View>
          <ThemedText type="small" themeColor="textSecondary">
            You can leave this screen. Keep KAMI open until it finishes.
          </ThemedText>
          {current.stop ? <Button label="Stop" kind="plain" onPress={current.stop} /> : null}
        </Card>
      ) : current?.step === 'preview' ? (
        <PreviewCard preview={current.preview} onConfirm={() => void current.confirm()} />
      ) : current?.step === 'done' ? (
        <SummaryCard summary={current.summary} />
      ) : (
        <>
          {current?.step === 'failed' ? (
            <Card>
              <ThemedText type="smallBold">Import failed</ThemedText>
              <ThemedText type="small" themeColor="danger" selectable accessibilityLiveRegion="polite">
                {current.message}
              </ThemedText>
              <Button label="OK" kind="plain" onPress={dismissImport} />
            </Card>
          ) : null}
          {GROUPS.map((group) => (
            <View key={group.title} style={styles.stack}>
              <ThemedText type="heading" accessibilityRole="header">
                {group.title}
              </ThemedText>
              <View style={[styles.card, styles.rows, { backgroundColor: theme.backgroundElement }]}>
                {group.sources.map((source, i) => (
                  <Pressable
                    key={source.name}
                    accessibilityRole="button"
                    accessibilityLabel={`Import from ${source.name}`}
                    accessibilityHint={source.how}
                    onPress={() => void pick(source)}
                    style={({ pressed }) => [
                      styles.row,
                      i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.border },
                      pressed && { opacity: 0.6 },
                    ]}>
                    <View style={styles.rowText}>
                      <ThemedText>{source.name}</ThemedText>
                      <ThemedText type="small" themeColor="textSecondary">
                        {source.how}
                      </ThemedText>
                    </View>
                    <Ionicons name="document-outline" size={20} color={theme.accent} />
                  </Pressable>
                ))}
              </View>
              <ThemedText type="caption" themeColor="textSecondary">
                {group.note}
              </ThemedText>
            </View>
          ))}
        </>
      )}
    </ScrollView>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  const theme = useTheme();
  return <View style={[styles.card, styles.padded, { backgroundColor: theme.backgroundElement }]}>{children}</View>;
}

function PreviewCard({ preview, onConfirm }: { preview: Preview; onConfirm: () => void }) {
  const { title, kind, fresh, facts, notes, unmatched } = preview;
  return (
    <Card>
      <ThemedText type="heading" accessibilityRole="header">
        {title}
      </ThemedText>
      {facts.map(({ label, count }) => (
        <View key={label} accessible style={styles.fact}>
          <ThemedText style={styles.rowText}>{label}</ThemedText>
          <ThemedText>{count}</ThemedText>
        </View>
      ))}
      {notes.map((note) => (
        <ThemedText key={note} type="small" themeColor="textSecondary">
          {note}
        </ThemedText>
      ))}
      <UnmatchedList unmatched={unmatched} />
      <Button
        label={fresh ? `Import ${plural(fresh, kind === 'links' ? 'link' : 'film')}` : 'Nothing new to import'}
        onPress={onConfirm}
        disabled={!fresh}
      />
      <Button label="Cancel" kind="plain" onPress={dismissImport} />
    </Card>
  );
}

function SummaryCard({ summary }: { summary: Summary }) {
  return (
    <Card>
      <ThemedText type="heading" accessibilityRole="header">
        {summary.title}
      </ThemedText>
      {summary.lines.map((line) => (
        <ThemedText key={line} selectable>
          {line}
        </ThemedText>
      ))}
      <UnmatchedList unmatched={summary.unmatched} />
      <Button label="Done" onPress={dismissImport} />
    </Card>
  );
}

function UnmatchedList({ unmatched }: { unmatched: Unmatched | null }) {
  if (!unmatched) return null;
  // The server names at most 25 films for each batch.
  const more = unmatched.count - unmatched.titles.length;
  return (
    <View style={styles.stack}>
      <ThemedText type="smallBold">Not found on TMDB</ThemedText>
      <ThemedText type="small" themeColor="textSecondary" selectable>
        {[...unmatched.titles, ...(more > 0 ? [`and ${more} more`] : [])].join('\n')}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.three, gap: Spacing.four, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center' },
  stack: { gap: Spacing.two },
  card: { borderRadius: Radius.lg, borderCurve: 'continuous' },
  padded: { padding: Spacing.three, gap: Spacing.three },
  rows: { paddingHorizontal: Spacing.three },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, minHeight: 44, paddingVertical: Spacing.three },
  rowText: { flex: 1, gap: Spacing.half },
  fact: { flexDirection: 'row', gap: Spacing.three },
});
