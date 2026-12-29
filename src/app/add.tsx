import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CheckRow } from '@/components/check-row';
import { toastSaved } from '@/components/save-flow';
import { ThemedText } from '@/components/themed-text';
import { Button, Field } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { BULK_LIMIT, saveLink, saveLinks, type BulkResult } from '@/lib/library-actions';
import { linksIn } from '@/lib/links';
import { usePrefs } from '@/lib/prefs';

/** Save one link (opens it) or paste several, one per line, to save them all at once. */
export default function AddScreen() {
  const theme = useTheme();
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [readImages, setReadImages] = useState(false);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<BulkResult | null>(null);
  const detectClipboard = usePrefs((s) => s.prefs.detectClipboard);

  // Offer whatever link is on the clipboard.
  useEffect(() => {
    if (!detectClipboard) return;
    Clipboard.getStringAsync()
      .then((t) => {
        if (t && linksIn(t).length) setText((cur) => cur || t.trim());
      })
      .catch(() => undefined);
  }, [detectClipboard]);

  const links = linksIn(text);
  const many = links.length > 1;

  const save = async () => {
    if (saving) return;
    setError(null);
    setResult(null);
    if (!links.length) return setError('That does not look like a valid URL.');
    setSaving(true);
    if (many) {
      const res = await saveLinks(links);
      setSaving(false);
      setResult(res);
      if (!res.failed.length) setText('');
      return;
    }
    const res = await saveLink(links[0], { readImages });
    setSaving(false);
    if (!res.ok) return setError(res.error);
    // Open straight into the article; the list updates underneath.
    router.dismissTo('/');
    router.push({ pathname: '/article/[id]', params: { id: res.id } });
    toastSaved(res, { opened: true });
  };

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <ThemedText type="title">Save a link</ThemedText>
        <ThemedText themeColor="textSecondary">
          Paste an article or post URL — or up to {BULK_LIMIT}, one per line. KAMI keeps them for offline reading.
        </ThemedText>
        <Field
          autoFocus
          placeholder="https://…"
          keyboardType="url"
          autoCapitalize="none"
          autoCorrect={false}
          multiline
          value={text}
          editable={!saving}
          onChangeText={(t) => {
            setText(t);
            setError(null);
            setResult(null);
          }}
          style={styles.input}
        />
        {many ? (
          <ThemedText type="small" themeColor="textSecondary">
            {links.length > BULK_LIMIT ? `${links.length} links — the first ${BULK_LIMIT} will be saved.` : `${links.length} links found.`}
          </ThemedText>
        ) : null}
        {many ? null : <CheckRow label="Read text from images" checked={readImages} disabled={saving} onChange={setReadImages} />}
        {error ? (
          <ThemedText type="small" selectable themeColor="danger">
            {error}
          </ThemedText>
        ) : null}
        {result ? (
          <ThemedText type="small" selectable themeColor={result.failed.length ? 'danger' : 'textSecondary'}>
            Saved {result.saved}
            {result.skipped ? `, ${result.skipped} already in your library` : ''}
            {result.failed.length ? `, ${result.failed.length} failed:\n${result.failed.map((f) => `${f.url} — ${f.error}`).join('\n')}` : '.'}
          </ThemedText>
        ) : null}
        <Button
          label={saving ? 'Saving…' : many ? `Save ${Math.min(links.length, BULK_LIMIT)} links` : 'Save'}
          onPress={save}
          disabled={!text.trim() || saving}
        />
        <Button label={result && !result.failed.length ? 'Done' : 'Cancel'} kind="plain" onPress={() => router.back()} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  body: { padding: Spacing.four, gap: Spacing.three },
  input: { minHeight: 52, maxHeight: 220, textAlignVertical: 'top' },
});
