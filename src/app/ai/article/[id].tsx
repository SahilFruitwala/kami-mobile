import { Ionicons } from '@expo/vector-icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AiChat } from '@/components/ai-chat';
import { ThemedText } from '@/components/themed-text';
import { showToast } from '@/components/toast';
import { Button, Chip, Empty, NeedsAccount, Segmented } from '@/components/ui';
import { MaxContentWidth, Radius, Spacing, Type } from '@/constants/theme';
import { aiKeys, useAiStatus } from '@/hooks/use-ai';
import { useFolders, useItem } from '@/hooks/use-library';
import { useTheme } from '@/hooks/use-theme';
import { aiApi, type ArticleSummary } from '@/lib/api/ai';
import { describeError } from '@/lib/api/errors';
import { libraryApi } from '@/lib/api/library';
import type { LibraryItem } from '@/lib/api/types';
import { patchItemLocal, upsertItems, type LocalItem } from '@/lib/db/items';
import { addTag, setFolder } from '@/lib/library-actions';
import { serverReady } from '@/lib/server-ready';

type Tab = 'gist' | 'ask';

const ASK_EXAMPLES = ['What is the main argument?', 'What evidence does the author give?', 'What would a critic say?'];

/**
 * AI for one article (web `ReaderAi`): the gist — a cached summary with key points and filing
 * suggestions, Auto-tag and "Remove ads & clutter" — and a chat about the piece. `ask` opens the
 * chat prefilled (a passage selected in the reader).
 */
export default function ArticleAiScreen() {
  const { id, ask } = useLocalSearchParams<{ id: string; ask?: string }>();
  const { data: item } = useItem(id);
  const ai = useAiStatus();
  const [tab, setTab] = useState<Tab>(ask ? 'ask' : 'gist');
  const theme = useTheme();
  // Native stack header above the chat.
  const headerHeight = useSafeAreaInsets().top + 44;

  if (!serverReady) return <NeedsAccount what="AI features" />;
  if (item === undefined) return <Empty icon="hourglass-outline" title="Loading…" />;
  if (item === null) return <Empty icon="alert-circle-outline" title="Article not found" hint="It may have been deleted." />;
  if (!ai.enabled) return <Empty icon="sparkles-outline" title="AI isn't set up" hint="This KAMI server has no AI provider key, so summaries and chat are off." />;

  return (
    <View style={[styles.flex, { backgroundColor: theme.background }]}>
      <View style={styles.seg}>
        <Segmented<Tab>
          label="Gist or ask"
          stretch
          value={tab}
          onChange={setTab}
          options={[
            { id: 'gist', label: 'Gist', icon: 'sparkles-outline' },
            { id: 'ask', label: 'Ask this article', icon: 'chatbubble-ellipses-outline' },
          ]}
        />
      </View>
      {tab === 'gist' ? (
        <Gist item={item} />
      ) : (
        <AiChat
          path={aiApi.articleChatUrl(item.id)}
          intro="Ask anything about this piece. Select a passage in the reader and tap Ask to question it directly."
          examples={ASK_EXAMPLES}
          placeholder="Ask about this article…"
          seed={ask ?? null}
          headerOffset={headerHeight}
        />
      )}
    </View>
  );
}

function Gist({ item }: { item: LocalItem }) {
  const theme = useTheme();
  const qc = useQueryClient();
  const key = aiKeys.summary(item.id);
  const query = useQuery({ queryKey: key, queryFn: () => aiApi.summary(item.id), staleTime: Infinity, retry: false });
  const summarize = useMutation({
    mutationFn: () => aiApi.summarize(item.id),
    onSuccess: (summary) => qc.setQueryData(key, summary),
    onError: (e) => Alert.alert('Could not summarize', describeError(e, 'Could not summarize this article.')),
  });
  const summary = query.data ?? null;

  return (
    <ScrollView contentContainerStyle={styles.page}>
      <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <View style={styles.cardHead}>
          <ThemedText type="label" themeColor="textSecondary">
            Gist
          </ThemedText>
          {summary ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Summarize again" disabled={summarize.isPending} onPress={() => summarize.mutate()} hitSlop={8}>
              {summarize.isPending ? <ActivityIndicator size="small" color={theme.textSecondary} /> : <Ionicons name="refresh" size={17} color={theme.textSecondary} />}
            </Pressable>
          ) : null}
        </View>
        {query.isPending ? (
          <View style={[styles.skeleton, { backgroundColor: theme.backgroundElement }]} />
        ) : query.isError && !summary ? (
          <ThemedText type="small" themeColor="textSecondary">
            {describeError(query.error, 'Could not load the summary.')}
          </ThemedText>
        ) : summary ? (
          <SummaryBody item={item} summary={summary} />
        ) : (
          <>
            <ThemedText type="serif" themeColor="textSoft" style={styles.italic}>
              A short summary, the key points, and a folder to file it in.
            </ThemedText>
            <Button label={summarize.isPending ? 'Reading…' : 'Summarize'} icon="sparkles" disabled={summarize.isPending} onPress={() => summarize.mutate()} />
          </>
        )}
      </View>
      <View style={styles.actions}>
        <AutoTag item={item} />
        <Tidy item={item} />
      </View>
    </ScrollView>
  );
}

function SummaryBody({ item, summary }: { item: LocalItem; summary: ArticleSummary }) {
  const theme = useTheme();
  const { data: folders } = useFolders();
  const folder = summary.folderId && summary.folderId !== item.folderId ? folders?.find((f) => f.id === summary.folderId) : undefined;
  const have = new Set(item.tags.map((t) => t.toLowerCase()));
  const tags = summary.tags.filter((t) => !have.has(t.toLowerCase()));

  return (
    <View style={styles.body}>
      {summary.stale ? (
        <ThemedText type="caption" style={{ color: theme.accentRed }}>
          The text changed since this summary. Summarize again to refresh it.
        </ThemedText>
      ) : null}
      <ThemedText type="serif" style={styles.tldr}>
        {summary.tldr}
      </ThemedText>
      {summary.keyPoints.map((point, i) => (
        <View key={i} style={styles.point}>
          <View style={[styles.bullet, { backgroundColor: theme.textSecondary }]} />
          <ThemedText type="serif" themeColor="textSoft" style={[styles.flex, styles.pointText]}>
            {point}
          </ThemedText>
        </View>
      ))}
      {folder || tags.length ? (
        <View style={[styles.suggest, { borderTopColor: theme.border }]}>
          <ThemedText type="label" themeColor="textSecondary">
            Suggested
          </ThemedText>
          <View style={styles.chips}>
            {folder ? (
              <Chip
                label={folder.name}
                icon="folder-outline"
                onPress={() => {
                  void setFolder(item.id, folder.id);
                  showToast(`Filed in ${folder.name}`);
                }}
              />
            ) : null}
            {tags.map((t) => (
              <Chip
                key={t}
                label={`#${t}`}
                icon="add"
                onPress={() => {
                  void addTag(item.id, t);
                  showToast(`Tagged ${t}`);
                }}
              />
            ))}
          </View>
        </View>
      ) : null}
    </View>
  );
}

/** Up to three categories from the fixed list; the server saves them. */
function AutoTag({ item }: { item: LocalItem }) {
  const run = useMutation({
    mutationFn: () => aiApi.autoTag(item.id),
    onSuccess: async ({ tags }) => {
      const added = tags.filter((t) => !item.tags.some((x) => x.toLowerCase() === t.toLowerCase()));
      await patchItemLocal(item.id, { tags });
      showToast(added.length ? `Tagged: ${added.join(', ')}` : 'Already tagged with the best-fit categories');
    },
    onError: (e) => Alert.alert('Could not auto-tag', describeError(e, 'Could not auto-tag this article.')),
  });
  return (
    <Action
      icon="pricetags-outline"
      label={run.isPending ? 'Tagging…' : 'Auto-tag'}
      hint="Adds up to three categories (technology, science, business…)"
      busy={run.isPending}
      onPress={() => run.mutate()}
    />
  );
}

const toServer = ({ pending: _pending, ...rest }: LocalItem): LibraryItem => rest;

/** Strip sponsor blocks, prompts and footers; saved to the account with an undo. */
function Tidy({ item }: { item: LocalItem }) {
  const qc = useQueryClient();
  const save = async (next: LocalItem) => {
    await libraryApi.items.upsert(toServer(next));
    await upsertItems([next]);
    void qc.invalidateQueries({ queryKey: aiKeys.summary(item.id) });
  };
  const run = useMutation({
    mutationFn: () => aiApi.tidy(item.id),
    onSuccess: async (result) => {
      if (!result.removed.length) return showToast('Nothing to tidy: this copy is all the piece itself.');
      const before = item;
      try {
        await save({ ...item, contentHtml: result.contentHtml });
      } catch (e) {
        return Alert.alert('Could not save the tidied copy', describeError(e));
      }
      showToast(`Removed ${result.removed.length} block${result.removed.length === 1 ? '' : 's'} of clutter`, {
        label: 'Undo',
        onPress: () => void save(before).catch((e) => Alert.alert('Could not undo', describeError(e))),
      });
    },
    onError: (e) => Alert.alert('Could not tidy', describeError(e, 'Could not tidy this copy.')),
  });
  return (
    <Action
      icon="color-wand-outline"
      label={run.isPending ? 'Cleaning…' : 'Remove ads & clutter'}
      hint="Drops sponsor slots, subscribe prompts and footers"
      busy={run.isPending}
      disabled={!item.contentHtml}
      onPress={() => run.mutate()}
    />
  );
}

function Action({ icon, label, hint, busy, disabled, onPress }: { icon: keyof typeof Ionicons.glyphMap; label: string; hint: string; busy: boolean; disabled?: boolean; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint={hint}
      disabled={busy || disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.action, { backgroundColor: theme.surface, borderColor: theme.border, opacity: disabled ? 0.4 : pressed ? 0.7 : 1 }]}>
      {busy ? <ActivityIndicator size="small" color={theme.text} /> : <Ionicons name={icon} size={18} color={theme.text} />}
      <View style={styles.flex}>
        <ThemedText type="smallBold">{label}</ThemedText>
        <ThemedText type="caption" themeColor="textSecondary">
          {hint}
        </ThemedText>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  seg: { paddingHorizontal: Spacing.three, paddingVertical: Spacing.two, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center' },
  page: { padding: Spacing.three, gap: Spacing.three, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center' },
  card: { borderWidth: 1, borderRadius: Radius.card, padding: Spacing.three + 2, gap: Spacing.three },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  skeleton: { height: 72, borderRadius: 10 },
  italic: { fontFamily: Type.displayItalic },
  body: { gap: Spacing.two + 2 },
  tldr: { fontFamily: Type.display, fontSize: 18, lineHeight: 27 },
  point: { flexDirection: 'row', gap: Spacing.two, alignItems: 'flex-start' },
  bullet: { width: 5, height: 5, borderRadius: 3, marginTop: 10 },
  pointText: { fontFamily: Type.display, fontSize: 16, lineHeight: 23 },
  suggest: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: Spacing.three, gap: Spacing.two, marginTop: Spacing.one },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  actions: { gap: Spacing.two },
  action: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, borderWidth: 1, borderRadius: Radius.card, padding: Spacing.three },
});
