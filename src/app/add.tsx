import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Button, Field } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { normalizeUrl, saveLink } from '@/lib/library-actions';
import { usePrefs } from '@/lib/prefs';

export default function AddScreen() {
  const theme = useTheme();
  const [url, setUrl] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const detectClipboard = usePrefs((s) => s.prefs.detectClipboard);

  // Offer whatever link is on the clipboard.
  useEffect(() => {
    if (!detectClipboard) return;
    Clipboard.getStringAsync()
      .then((text) => {
        if (text && normalizeUrl(text)) setUrl((cur) => cur || text.trim());
      })
      .catch(() => undefined);
  }, [detectClipboard]);

  const save = async () => {
    if (saving) return;
    if (!normalizeUrl(url)) return setError('That does not look like a valid URL.');
    setSaving(true);
    const res = await saveLink(url);
    setSaving(false);
    if (!res.ok) return setError(res.error);
    // Open straight into the article; the list updates underneath.
    router.dismissTo('/');
    router.push(`/article/${res.id}`);
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }}>
      <View style={{ padding: Spacing.four, gap: Spacing.three }}>
        <ThemedText type="title">Save a link</ThemedText>
        <ThemedText themeColor="textSecondary">Paste an article or post URL. KAMI keeps it for offline reading.</ThemedText>
        <Field
          autoFocus
          placeholder="https://…"
          keyboardType="url"
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="done"
          value={url}
          editable={!saving}
          onChangeText={(t) => {
            setUrl(t);
            setError(null);
          }}
          onSubmitEditing={save}
        />
        {error ? (
          <ThemedText type="small" selectable themeColor="danger">
            {error}
          </ThemedText>
        ) : null}
        <Button label={saving ? 'Saving…' : 'Save'} onPress={save} disabled={!url.trim() || saving} />
        <Button label="Cancel" kind="plain" onPress={() => router.back()} />
      </View>
    </SafeAreaView>
  );
}
