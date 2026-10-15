import { Ionicons } from '@expo/vector-icons';
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';

import { ExtractForm } from '@/components/extract-form';
import { RequireServer } from '@/components/require-server';
import { ThemedText } from '@/components/themed-text';
import { Button, Empty, IconButton, Notice, Sheet } from '@/components/ui';
import { MaxContentWidth, Spacing, Type } from '@/constants/theme';
import { useExtractsOverview } from '@/hooks/use-extracts';
import { useTheme } from '@/hooks/use-theme';
import { describeError } from '@/lib/api/errors';
import type { ExtractSource } from '@/lib/api/extracts';
import { serverReady } from '@/lib/server-ready';
import { timeAgo } from '@/lib/format';

/** Saved pages + questions that Firecrawl answers on demand (web `/extracts`). */
export default function ExtractsScreen() {
  const [creating, setCreating] = useState(false);
  return (
    <>
      <Stack.Screen
        options={{ headerRight: () => (serverReady ? <IconButton name="add-circle-outline" label="New extract" onPress={() => setCreating(true)} /> : null) }}
      />
      <RequireServer what="Extracts">
        <Sources onNew={() => setCreating(true)} />
      </RequireServer>
      <Sheet visible={creating} onClose={() => setCreating(false)} title="New extract">
        {creating ? (
          <ExtractForm
            onSaved={(id) => {
              setCreating(false);
              router.push(`/extracts/${id}`);
            }}
          />
        ) : null}
      </Sheet>
    </>
  );
}

function Sources({ onNew }: { onNew: () => void }) {
  const overview = useExtractsOverview();
  const sources = overview.data?.sources ?? [];
  return (
    <FlatList
      data={sources}
      keyExtractor={(s) => s.id}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={sources.length ? styles.list : styles.grow}
      refreshControl={<RefreshControl refreshing={overview.isRefetching} onRefresh={() => void overview.refetch()} />}
      ListHeaderComponent={
        overview.data && !overview.data.enabled ? (
          <Notice icon="information-circle-outline" text="Firecrawl isn't set up on this server yet, so extracts can't run." />
        ) : null
      }
      ListEmptyComponent={
        overview.isPending ? (
          <Empty icon="hourglass-outline" title="Loading…" />
        ) : overview.error ? (
          <Empty icon="cloud-offline-outline" title="Could not load extracts" hint={describeError(overview.error)} />
        ) : (
          <View style={styles.grow}>
            <Empty
              icon="scan-outline"
              title="No extracts yet"
              hint="Save a page and a question — say, this week's top launches. Run it whenever you like and keep the answers you want."
            />
            <Button label="New extract" icon="add" onPress={onNew} style={styles.cta} />
          </View>
        )
      }
      renderItem={({ item }) => <SourceCard source={item} />}
    />
  );
}

function SourceCard({ source }: { source: ExtractSource }) {
  const theme = useTheme();
  let host = source.url;
  try {
    host = new URL(source.url).hostname.replace(/^www\./, '');
  } catch {
    // keep the raw URL
  }
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push(`/extracts/${source.id}`)}
      style={({ pressed }) => [styles.card, { backgroundColor: theme.backgroundElement, borderColor: theme.border, opacity: pressed ? 0.7 : 1 }]}>
      <View style={styles.row}>
        <ThemedText type="smallBold" style={styles.flex} numberOfLines={1}>
          {source.name}
        </ThemedText>
        {source.pending ? (
          <View style={[styles.badge, { backgroundColor: theme.accent }]}>
            <ThemedText type="caption" style={[styles.badgeText, { color: theme.onAccent }]}>
              REVIEW
            </ThemedText>
          </View>
        ) : null}
        {source.lastError ? <Ionicons name="alert-circle" size={16} color={theme.danger} accessibilityLabel="Last run failed" /> : null}
      </View>
      <ThemedText type="caption" themeColor="textSecondary">
        {host} · {source.lastRunAt ? `run ${timeAgo(source.lastRunAt) === 'now' ? 'just now' : `${timeAgo(source.lastRunAt)} ago`}` : 'never run'} · {source.acceptedCount} kept
      </ThemedText>
      <ThemedText type="small" numberOfLines={2}>
        {source.question}
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  grow: { flexGrow: 1, justifyContent: 'center' },
  list: { padding: Spacing.three, gap: Spacing.three, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center' },
  card: { borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, padding: Spacing.three, gap: Spacing.one },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  badge: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 1 },
  badgeText: { fontFamily: Type.sansSemiBold },
  cta: { alignSelf: 'center', marginBottom: Spacing.six },
});
