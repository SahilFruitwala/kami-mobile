import { useMutation, useQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { showToast } from '@/components/toast';
import { Button, Empty, NeedsAccount } from '@/components/ui';
import { MaxContentWidth, Radius, Spacing, Type } from '@/constants/theme';
import { aiKeys, useAiStatus } from '@/hooks/use-ai';
import { useFeedActions } from '@/hooks/use-feeds';
import { useTheme } from '@/hooks/use-theme';
import { aiApi, type FeedDigest } from '@/lib/api/ai';
import { describeError } from '@/lib/api/errors';
import type { FeedEntryPage } from '@/lib/api/feeds';
import { timeAgo } from '@/lib/format';
import { serverReady } from '@/lib/server-ready';

/** A digest of unread entries: picks worth your time, what the rest are about, what to skip (web `FeedDigest`). */
export default function DigestScreen() {
  const theme = useTheme();
  const ai = useAiStatus();
  const qc = useQueryClient();
  const { feedId: param } = useLocalSearchParams<{ feedId?: string }>();
  const feedId = param || null;
  const key = aiKeys.feedDigest(feedId);
  const query = useQuery({ queryKey: key, queryFn: () => aiApi.feedDigest(feedId), enabled: serverReady && ai.enabled, staleTime: Infinity, retry: false });
  const make = useMutation({
    mutationFn: () => aiApi.makeFeedDigest(feedId),
    onSuccess: (d) => qc.setQueryData(key, d),
    onError: (e) => Alert.alert('Could not make a digest', describeError(e)),
  });

  if (!serverReady) return <NeedsAccount what="AI features" />;
  if (!ai.enabled) return <Empty icon="sparkles-outline" title="AI isn't set up" hint="This KAMI server has no AI provider key." />;
  if (query.isPending) return <Empty icon="hourglass-outline" title="Loading…" />;

  const digest = query.data ?? null;
  return (
    <ScrollView style={{ backgroundColor: theme.background }} contentContainerStyle={styles.page}>
      {digest ? (
        <ThemedText type="caption" themeColor="textSecondary">
          {digest.entryCount} unread · made {timeAgo(digest.createdAt)} ago
        </ThemedText>
      ) : (
        <ThemedText type="serif" themeColor="textSoft" style={styles.lede}>
          Skim what&apos;s unread: the posts most worth your time, what the rest are about, and what you can safely skip.
        </ThemedText>
      )}
      <Button
        label={make.isPending ? 'Reading the pile…' : digest ? 'Refresh' : 'Digest unread'}
        icon={digest ? 'refresh' : 'sparkles'}
        kind={digest ? 'plain' : 'primary'}
        disabled={make.isPending}
        onPress={() => make.mutate()}
      />
      {digest ? <DigestBody digest={digest} /> : null}
    </ScrollView>
  );
}

function DigestBody({ digest }: { digest: FeedDigest }) {
  const theme = useTheme();
  const qc = useQueryClient();
  const { markRead } = useFeedActions();

  // Entry links come from whichever entry lists are cached; a pick without one is shown but not tappable.
  const urlOf = (entryId: string) => {
    for (const [, data] of qc.getQueriesData<InfiniteData<FeedEntryPage>>({ queryKey: ['feed-entries'] })) {
      for (const page of data?.pages ?? []) {
        const hit = page.entries.find((e) => e.id === entryId);
        if (hit) return hit.url;
      }
    }
    return null;
  };
  const open = (entryId: string) => {
    const url = urlOf(entryId);
    if (!url) return;
    markRead.mutate([entryId]);
    void WebBrowser.openBrowserAsync(url);
  };

  return (
    <View style={styles.body}>
      {digest.overview ? (
        <ThemedText type="serif" style={styles.lede}>
          {digest.overview}
        </ThemedText>
      ) : null}
      {digest.picks.length ? (
        <View style={styles.section}>
          <ThemedText type="label" themeColor="textSecondary">
            Worth your time
          </ThemedText>
          {digest.picks.map((p, i) => (
            <Pressable key={p.entryId} accessibilityRole="link" onPress={() => open(p.entryId)} style={[styles.pick, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <ThemedText type="heading" style={{ color: theme.accentRed }}>
                {i + 1}
              </ThemedText>
              <View style={styles.flex}>
                <ThemedText type="serif">{p.title}</ThemedText>
                <ThemedText type="caption" themeColor="textSecondary">
                  {p.feedTitle} · {p.why}
                </ThemedText>
              </View>
            </Pressable>
          ))}
        </View>
      ) : null}
      {digest.topics.length ? (
        <View style={styles.section}>
          <ThemedText type="label" themeColor="textSecondary">
            What the rest are about
          </ThemedText>
          {digest.topics.map((t) => (
            <View key={t.title} style={styles.topic}>
              <ThemedText type="smallBold">{t.title}</ThemedText>
              <ThemedText type="small" themeColor="textSoft">
                {t.summary}
              </ThemedText>
              {t.entries.slice(0, 4).map((e) => (
                <Pressable key={e.entryId} accessibilityRole="link" onPress={() => open(e.entryId)} hitSlop={4}>
                  <ThemedText type="caption" themeColor="textSecondary" numberOfLines={1}>
                    · {e.title || '(untitled)'}
                  </ThemedText>
                </Pressable>
              ))}
            </View>
          ))}
        </View>
      ) : null}
      {digest.skipIds.length ? (
        <Button
          kind="plain"
          icon="checkmark-done-outline"
          label={`Mark the ${digest.skipIds.length} skippable entr${digest.skipIds.length === 1 ? 'y' : 'ies'} read`}
          onPress={() => {
            markRead.mutate(digest.skipIds);
            showToast(`Marked ${digest.skipIds.length} entries read`);
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  page: { padding: Spacing.three, gap: Spacing.three, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center' },
  lede: { fontFamily: Type.display, fontSize: 18, lineHeight: 26 },
  body: { gap: Spacing.four, marginTop: Spacing.two },
  section: { gap: Spacing.two },
  pick: { flexDirection: 'row', gap: Spacing.three, borderWidth: 1, borderRadius: Radius.card, padding: Spacing.three },
  topic: { gap: 4 },
});
