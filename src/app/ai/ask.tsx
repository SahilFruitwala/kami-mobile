import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AiChat } from '@/components/ai-chat';
import { ThemedText } from '@/components/themed-text';
import { Button, Empty, Field, NeedsAccount, Segmented } from '@/components/ui';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { aiKeys, useAiStatus } from '@/hooks/use-ai';
import { useTheme } from '@/hooks/use-theme';
import { aiApi, type AskMetadata, type LibraryHit } from '@/lib/api/ai';
import { describeError } from '@/lib/api/errors';
import { serverReady } from '@/lib/server-ready';

type Mode = 'ask' | 'find';

const ASK_EXAMPLES = ["What have I saved about habits and focus?", "Summarize what I've highlighted this month.", 'Which pieces disagree with each other?'];

const openArticle = (id: string) => router.push({ pathname: '/article/[id]', params: { id } });

/** "Ask your library" — a cited chat over saved work, plus search by meaning (web `LibraryAsk`). */
export default function AskScreen() {
  const theme = useTheme();
  const ai = useAiStatus();
  const [mode, setMode] = useState<Mode>('ask');
  const headerHeight = useSafeAreaInsets().top + 44;

  if (!serverReady) return <NeedsAccount what="AI features" />;
  if (!ai.enabled) return <Empty icon="sparkles-outline" title="AI isn't set up" hint="This KAMI server has no AI provider key." />;

  return (
    <View style={[styles.flex, { backgroundColor: theme.background }]}>
      <View style={styles.seg}>
        <Segmented<Mode>
          label="Ask or find"
          stretch
          value={mode}
          onChange={setMode}
          options={[
            { id: 'ask', label: 'Ask', icon: 'chatbubble-ellipses-outline' },
            { id: 'find', label: ai.semanticSearch ? 'Find by meaning' : 'Find', icon: 'search' },
          ]}
        />
      </View>
      {mode === 'ask' ? (
        <AiChat
          path={aiApi.askUrl}
          intro="Questions are answered from your saved articles, highlights and notes, with numbered sources."
          examples={ASK_EXAMPLES}
          placeholder="Ask your library…"
          headerOffset={headerHeight}
          renderMetadata={(m) => <Sources metadata={m as AskMetadata} />}
        />
      ) : (
        <Find />
      )}
    </View>
  );
}

function Sources({ metadata }: { metadata: AskMetadata }) {
  const theme = useTheme();
  const sources = metadata.sources ?? [];
  if (!sources.length) return null;
  return (
    <View style={styles.sources} accessibilityLabel="Sources">
      {sources.map((s) => (
        <Pressable
          key={s.n}
          accessibilityRole="link"
          onPress={() => openArticle(s.articleId)}
          style={({ pressed }) => [styles.source, { backgroundColor: theme.backgroundElement, opacity: pressed ? 0.7 : 1 }]}>
          <ThemedText type="caption" style={{ color: theme.accentRed }}>
            [{s.n}]
          </ThemedText>
          {s.kind === 'highlights' ? <Ionicons name="color-fill-outline" size={11} color={theme.textSecondary} accessibilityLabel="Highlights" /> : null}
          <ThemedText type="caption" themeColor="textSoft" numberOfLines={1} style={styles.sourceTitle}>
            {s.title}
          </ThemedText>
        </Pressable>
      ))}
    </View>
  );
}

function Find() {
  const theme = useTheme();
  const [draft, setDraft] = useState('');
  const [q, setQ] = useState('');
  const query = useQuery({
    queryKey: aiKeys.search(q),
    queryFn: ({ signal }) => aiApi.search(q, signal),
    enabled: q.length >= 2,
    staleTime: 5 * 60_000,
    retry: false,
  });
  const submit = () => setQ(draft.trim());

  return (
    <FlatList
      data={query.data?.hits ?? []}
      keyExtractor={(h) => `${h.kind}:${h.articleId}`}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.page}
      ListHeaderComponent={
        <View style={styles.findHead}>
          <View style={styles.findRow}>
            <Field
              value={draft}
              onChangeText={setDraft}
              placeholder="e.g. that essay about slowing down at work"
              maxLength={500}
              returnKeyType="search"
              onSubmitEditing={submit}
              autoCapitalize="sentences"
              style={styles.flex}
            />
            <Button label="Find" disabled={draft.trim().length < 2} onPress={submit} />
          </View>
          {query.isFetching ? (
            <View style={styles.row}>
              <ActivityIndicator size="small" color={theme.textSecondary} />
              <ThemedText type="small" themeColor="textSecondary">
                Searching…
              </ThemedText>
            </View>
          ) : query.isError ? (
            <ThemedText type="small" style={{ color: theme.danger }}>
              {describeError(query.error, 'Search failed.')}
            </ThemedText>
          ) : query.data && !query.data.hits.length ? (
            <ThemedText type="serif" themeColor="textSecondary">
              Nothing in your library matches that.
            </ThemedText>
          ) : null}
          {query.data && !query.data.semantic ? (
            <ThemedText type="caption" themeColor="textSecondary">
              Matching by keywords: semantic search isn&apos;t set up on this server.
            </ThemedText>
          ) : null}
        </View>
      }
      renderItem={({ item }) => <Hit hit={item} />}
    />
  );
}

function Hit({ hit }: { hit: LibraryHit }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => openArticle(hit.articleId)}
      style={({ pressed }) => [styles.hit, { borderBottomColor: theme.border, opacity: pressed ? 0.7 : 1 }]}>
      <View style={styles.row}>
        {hit.kind === 'highlights' ? <Ionicons name="color-fill-outline" size={14} color={theme.accentRed} accessibilityLabel="Highlights" /> : null}
        <ThemedText type="serif" numberOfLines={1} style={styles.flex}>
          {hit.title}
        </ThemedText>
      </View>
      <ThemedText type="small" themeColor="textSecondary" numberOfLines={2}>
        {hit.snippet}
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  seg: { paddingHorizontal: Spacing.three, paddingVertical: Spacing.two, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center' },
  page: { padding: Spacing.three, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center' },
  findHead: { gap: Spacing.three, marginBottom: Spacing.two },
  findRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  hit: { paddingVertical: Spacing.three, gap: Spacing.one, borderBottomWidth: StyleSheet.hairlineWidth },
  sources: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  source: { flexDirection: 'row', alignItems: 'center', gap: 4, maxWidth: 260, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  sourceTitle: { flexShrink: 1 },
});
