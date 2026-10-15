import { Ionicons } from '@expo/vector-icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Empty, NeedsAccount } from '@/components/ui';
import { MaxContentWidth, Radius, Spacing, Type } from '@/constants/theme';
import { aiKeys, useAiStatus } from '@/hooks/use-ai';
import { useTheme } from '@/hooks/use-theme';
import { aiApi, type WeeklyRecap } from '@/lib/api/ai';
import { describeError } from '@/lib/api/errors';
import { serverReady } from '@/lib/server-ready';

const DAY_MS = 86_400_000;
const openArticle = (id: string) => router.push({ pathname: '/article/[id]', params: { id } });

/** "Your week in reading": a recap made on demand (web `WeeklyRecap`). */
export default function RecapScreen() {
  const theme = useTheme();
  const ai = useAiStatus();
  const qc = useQueryClient();
  const [now] = useState(() => Date.now());
  const query = useQuery({ queryKey: aiKeys.recap(), queryFn: aiApi.weeklyRecap, enabled: serverReady && ai.enabled, staleTime: Infinity, retry: false });
  const make = useMutation({
    mutationFn: aiApi.makeWeeklyRecap,
    onSuccess: (recap) => qc.setQueryData(aiKeys.recap(), recap),
    onError: (e) => Alert.alert('Could not make a recap', describeError(e)),
  });

  if (!serverReady) return <NeedsAccount what="AI features" />;
  if (!ai.enabled) return <Empty icon="sparkles-outline" title="AI isn't set up" hint="This KAMI server has no AI provider key." />;
  if (query.isPending) return <Empty icon="hourglass-outline" title="Loading…" />;

  const recap = query.data ?? null;
  // An old recap stays visible but invites a fresh one.
  const old = recap ? now - recap.createdAt > 6 * DAY_MS : false;

  return (
    <ScrollView style={{ backgroundColor: theme.background }} contentContainerStyle={styles.page}>
      {recap ? (
        <>
          <RecapBody recap={recap} />
          <Button
            label={make.isPending ? 'Looking back…' : old ? 'New recap' : 'Refresh'}
            icon="refresh"
            kind="plain"
            disabled={make.isPending}
            onPress={() => make.mutate()}
          />
        </>
      ) : (
        <View style={styles.empty}>
          <ThemedText type="serif" themeColor="textSoft" style={styles.lede}>
            A short look back at what you saved and highlighted in the past seven days.
          </ThemedText>
          <Button label={make.isPending ? 'Looking back…' : 'Recap my week'} icon="sparkles" disabled={make.isPending} onPress={() => make.mutate()} />
        </View>
      )}
    </ScrollView>
  );
}

function RecapBody({ recap }: { recap: WeeklyRecap }) {
  const theme = useTheme();
  const { stats } = recap;
  return (
    <View style={styles.body}>
      <ThemedText type="caption" themeColor="textSecondary">
        {recap.from} → {recap.to} · {stats.saved} saved · {stats.finished} finished · {stats.highlights} highlight{stats.highlights === 1 ? '' : 's'}
      </ThemedText>
      <ThemedText type="serif" style={styles.lede}>
        {recap.recap}
      </ThemedText>
      {recap.themes.length ? (
        <View style={styles.themes}>
          {recap.themes.map((t) => (
            <View key={t} style={[styles.theme, { backgroundColor: theme.backgroundElement }]}>
              <ThemedText type="caption" themeColor="textSoft">
                {t}
              </ThemedText>
            </View>
          ))}
        </View>
      ) : null}
      {recap.standout ? (
        <Pressable accessibilityRole="link" onPress={() => openArticle(recap.standout!.articleId)} style={[styles.quote, { borderLeftColor: theme.accentRed }]}>
          <ThemedText type="serif" style={styles.quoteText}>
            “{recap.standout.text.length > 280 ? `${recap.standout.text.slice(0, 280)}…` : recap.standout.text}”
          </ThemedText>
          <ThemedText type="caption" themeColor="textSecondary">
            {recap.standout.title}
          </ThemedText>
        </Pressable>
      ) : null}
      {recap.prompt ? (
        <View style={[styles.box, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <ThemedText type="label" themeColor="textSecondary">
            Reflect
          </ThemedText>
          <ThemedText type="serif" themeColor="textSoft" style={styles.boxText}>
            {recap.prompt}
          </ThemedText>
        </View>
      ) : null}
      {recap.nextRead ? (
        <Pressable
          accessibilityRole="link"
          onPress={() => openArticle(recap.nextRead!.articleId)}
          style={({ pressed }) => [styles.next, { backgroundColor: theme.backgroundElement, opacity: pressed ? 0.7 : 1 }]}>
          <View style={styles.flex}>
            <ThemedText type="label" themeColor="textSecondary">
              Read next
            </ThemedText>
            <ThemedText type="smallBold" numberOfLines={1}>
              {recap.nextRead.title}
            </ThemedText>
            {recap.nextRead.reason ? (
              <ThemedText type="caption" themeColor="textSecondary">
                {recap.nextRead.reason}
              </ThemedText>
            ) : null}
          </View>
          <Ionicons name="arrow-forward" size={18} color={theme.text} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  page: { padding: Spacing.three, gap: Spacing.four, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center' },
  empty: { gap: Spacing.three, paddingTop: Spacing.three },
  body: { gap: Spacing.three },
  lede: { fontFamily: Type.display, fontSize: 19, lineHeight: 28 },
  themes: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  theme: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  quote: { borderLeftWidth: 2, paddingLeft: Spacing.three, gap: Spacing.one },
  quoteText: { fontFamily: Type.displayItalic, fontSize: 17, lineHeight: 25 },
  box: { borderWidth: 1, borderRadius: Radius.card, padding: Spacing.three, gap: Spacing.one },
  boxText: { fontFamily: Type.display },
  next: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, borderRadius: Radius.card, padding: Spacing.three },
});
