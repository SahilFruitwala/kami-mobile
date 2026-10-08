import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Button, Field } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useStore } from '@/lib/store';

export default function AddScreen() {
  const theme = useTheme();
  const saveUrl = useStore((s) => s.saveUrl);
  const [url, setUrl] = useState('');
  const [error, setError] = useState(false);

  const save = () => {
    const article = saveUrl(url);
    if (!article) return setError(true);
    router.replace('/');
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
          returnKeyType="done"
          value={url}
          onChangeText={(t) => {
            setUrl(t);
            setError(false);
          }}
          onSubmitEditing={save}
        />
        {error ? <ThemedText type="small" style={{ color: '#C0392B' }}>That does not look like a valid URL.</ThemedText> : null}
        <Button label="Save" onPress={save} disabled={!url.trim()} />
        <Button label="Cancel" kind="plain" onPress={() => router.back()} />
      </View>
    </SafeAreaView>
  );
}
