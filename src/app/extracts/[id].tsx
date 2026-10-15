import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { ExtractForm } from '@/components/extract-form';
import HtmlView from '@/components/html-view';
import { RequireServer } from '@/components/require-server';
import { ThemedText } from '@/components/themed-text';
import { Button, Empty, IconButton, Sheet } from '@/components/ui';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useExtractActions, useExtractResults, useExtractsOverview } from '@/hooks/use-extracts';
import { useTheme } from '@/hooks/use-theme';
import type { ExtractResult, ExtractSource } from '@/lib/api/extracts';
import { describeError } from '@/lib/api/errors';
import { timeAgo } from '@/lib/format';

type Actions = ReturnType<typeof useExtractActions>;

export default function ExtractScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <RequireServer what="Extracts">
      <Loader id={id} />
    </RequireServer>
  );
}

function Loader({ id }: { id: string }) {
  const overview = useExtractsOverview();
  const source = overview.data?.sources.find((s) => s.id === id);
  if (overview.isPending) return <Empty icon="hourglass-outline" title="Loading…" />;
  if (overview.error) return <Empty icon="cloud-offline-outline" title="Could not load this extract" hint={describeError(overview.error)} />;
  if (!source) return <Empty icon="scan-outline" title="Extract not found" hint="It may have been deleted." />;
  return <Detail source={source} enabled={overview.data.enabled} refreshing={overview.isRefetching} onRefresh={() => void overview.refetch()} />;
}

function Detail({ source, enabled, refreshing, onRefresh }: { source: ExtractSource; enabled: boolean; refreshing: boolean; onRefresh: () => void }) {
  const theme = useTheme();
  const actions = useExtractActions();
  const [editing, setEditing] = useState(false);
  const running = actions.run.isPending;

  const remove = () =>
    Alert.alert(`Delete “${source.name}”?`, `Its ${source.acceptedCount} saved result${source.acceptedCount === 1 ? '' : 's'} go too.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => actions.remove.mutate(source.id, { onSuccess: () => router.back() }) },
    ]);

  return (
    <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}>
      <Stack.Screen
        options={{
          title: source.name,
          headerRight: () => (
            <View style={styles.row}>
              <IconButton name="create-outline" label="Edit extract" onPress={() => setEditing(true)} />
              <IconButton name="trash-outline" label="Delete extract" color={theme.danger} onPress={remove} />
            </View>
          ),
        }}
      />
      <Pressable accessibilityRole="link" onPress={() => WebBrowser.openBrowserAsync(source.url)} style={styles.row}>
        <Ionicons name="open-outline" size={14} color={theme.accent} />
        <ThemedText type="small" style={{ color: theme.accent }} numberOfLines={1}>
          {source.url}
        </ThemedText>
      </Pressable>
      <ThemedText type="serif" style={styles.normal}>
        {source.question}
      </ThemedText>

      <View style={styles.row}>
        <Button
          label={running ? 'Asking Firecrawl…' : 'Run'}
          icon="play"
          disabled={!enabled || running}
          onPress={() => actions.run.mutate({ id: source.id })}
        />
        <Button label="Run live" kind="plain" disabled={!enabled || running} onPress={() => actions.run.mutate({ id: source.id, fresh: true })} />
        {running ? <ActivityIndicator color={theme.textSecondary} /> : null}
      </View>
      <ThemedText type="caption" themeColor="textSecondary">
        {source.lastRunAt ? `Last run ${timeAgo(source.lastRunAt) === 'now' ? 'just now' : `${timeAgo(source.lastRunAt)} ago`}` : 'Never run'}
        {enabled ? ' · Run live skips the cached copy of the page (up to 2 days old).' : ' · Firecrawl isn’t set up on this server.'}
      </ThemedText>
      {source.lastError ? (
        <View style={[styles.error, { borderColor: theme.danger }]}>
          <Ionicons name="alert-circle-outline" size={16} color={theme.danger} />
          <ThemedText type="small" style={styles.flex}>
            {source.lastError}
          </ThemedText>
        </View>
      ) : null}

      {source.pending ? <Pending result={source.pending} actions={actions} /> : null}
      <History source={source} actions={actions} />

      <Sheet visible={editing} onClose={() => setEditing(false)} title="Edit extract">
        {editing ? <ExtractForm source={source} onSaved={() => setEditing(false)} /> : null}
      </Sheet>
    </ScrollView>
  );
}

function Pending({ result, actions }: { result: ExtractResult; actions: Actions }) {
  const theme = useTheme();
  const busy = actions.accept.isPending || actions.discard.isPending;
  return (
    <View style={[styles.card, { borderColor: theme.accent, backgroundColor: theme.backgroundElement }]}>
      <View style={styles.row}>
        <ThemedText type="smallBold" style={styles.flex}>
          New result · review it
        </ThemedText>
        <CopyMarkdown markdown={result.markdown} />
      </View>
      <ResultBody result={result} />
      <View style={styles.row}>
        <Button label="Accept" icon="checkmark" disabled={busy} onPress={() => actions.accept.mutate(result.id)} style={styles.flex} />
        <Button label="Discard" kind="plain" disabled={busy} onPress={() => actions.discard.mutate(result.id)} style={styles.flex} />
      </View>
    </View>
  );
}

function History({ source, actions }: { source: ExtractSource; actions: Actions }) {
  const theme = useTheme();
  const results = useExtractResults(source.id, source.acceptedCount > 0);
  const [open, setOpen] = useState<string | null>(null);

  if (source.acceptedCount === 0) {
    return (
      <ThemedText type="small" themeColor="textSecondary">
        Accepted results are kept here. Run the extract to get your first one.
      </ThemedText>
    );
  }
  return (
    <View style={styles.stack}>
      <ThemedText type="caption" themeColor="textSecondary">
        KEPT · {source.acceptedCount}
      </ThemedText>
      {results.isPending ? <ActivityIndicator color={theme.textSecondary} /> : null}
      {(results.data ?? []).map((r) => {
        const expanded = open === r.id || (open === null && r === results.data?.[0]);
        return (
          <View key={r.id} style={[styles.card, { borderColor: theme.border }]}>
            <View style={styles.row}>
              <Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => setOpen(expanded ? '' : r.id)} style={[styles.row, styles.flex]}>
                <Ionicons name={expanded ? 'chevron-down' : 'chevron-forward'} size={16} color={theme.textSecondary} />
                <ThemedText type="small" style={styles.flex}>
                  {new Date(r.acceptedAt ?? r.createdAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
                </ThemedText>
              </Pressable>
              <CopyMarkdown markdown={r.markdown} />
              <IconButton
                name="trash-outline"
                label="Delete result"
                color={theme.textSecondary}
                onPress={() =>
                  Alert.alert('Delete this saved result?', undefined, [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Delete', style: 'destructive', onPress: () => actions.discard.mutate(r.id) },
                  ])
                }
              />
            </View>
            {expanded ? <ResultBody result={r} /> : null}
          </View>
        );
      })}
    </View>
  );
}

function ResultBody({ result }: { result: ExtractResult }) {
  const theme = useTheme();
  return (
    <HtmlView
      dom={{ matchContents: true, scrollEnabled: false }}
      html={result.html}
      baseUrl={result.url}
      colors={{ text: theme.text, muted: theme.textSecondary, accent: theme.accent, border: theme.border, element: theme.backgroundSelected }}
      onOpenLink={async (href) => {
        if (/^https?:\/\//i.test(href)) await WebBrowser.openBrowserAsync(href);
      }}
    />
  );
}

function CopyMarkdown({ markdown }: { markdown: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <IconButton
      name={copied ? 'checkmark' : 'copy-outline'}
      label="Copy Markdown"
      onPress={() => {
        void Clipboard.setStringAsync(markdown);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
    />
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  normal: { fontWeight: '400' },
  content: { padding: Spacing.three, gap: Spacing.three, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center', paddingBottom: Spacing.six },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  stack: { gap: Spacing.two },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, padding: Spacing.three, gap: Spacing.three },
  error: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, borderWidth: 1, borderRadius: 12, padding: Spacing.three },
});
