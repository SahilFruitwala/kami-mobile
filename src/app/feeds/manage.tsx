import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';

import { RequireServer } from '@/components/require-server';
import { ThemedText } from '@/components/themed-text';
import { Button, Empty, Field, IconButton, Sheet } from '@/components/ui';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useFeedActions, useFeedsOverview } from '@/hooks/use-feeds';
import { useTheme } from '@/hooks/use-theme';
import { describeError } from '@/lib/api/errors';
import type { FeedSummary } from '@/lib/api/feeds';
import { exportOpml, importOpml } from '@/lib/export';
import { timeAgo } from '@/lib/format';

/** Subscriptions (rename, unfollow, errors), the newsletter address, and OPML in / out. */
export default function ManageFeedsScreen() {
  return (
    <RequireServer what="Feeds and newsletters">
      <Manage />
    </RequireServer>
  );
}

function Manage() {
  const theme = useTheme();
  const overview = useFeedsOverview();
  const { remove, rename, inbox } = useFeedActions();
  const [editing, setEditing] = useState<FeedSummary | null>(null);
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState<'import' | 'export' | null>(null);

  if (overview.isPending) return <Empty icon="hourglass-outline" title="Loading…" />;
  if (overview.error) return <Empty icon="cloud-offline-outline" title="Could not load your feeds" hint={describeError(overview.error)} />;
  const { feeds, inbox: mailbox } = overview.data;

  const confirmRemove = (f: FeedSummary) =>
    Alert.alert(`Unfollow “${f.title}”?`, 'Entries you saved to your library stay there.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Unfollow', style: 'destructive', onPress: () => remove.mutate(f.id) },
    ]);

  const saveTitle = () => {
    if (!editing) return;
    rename.mutate({ id: editing.id, title: title.trim() || null }, { onSuccess: () => setEditing(null) });
  };

  const runImport = async () => {
    setBusy('import');
    try {
      const res = await importOpml();
      if (res) Alert.alert('Import finished', `${res.added} feed${res.added === 1 ? '' : 's'} added${res.skipped ? `, ${res.skipped} already followed or unreadable` : ''}.`);
      void overview.refetch();
    } catch (e) {
      Alert.alert('Import failed', describeError(e));
    } finally {
      setBusy(null);
    }
  };

  const runExport = async () => {
    setBusy('export');
    try {
      await exportOpml();
    } catch (e) {
      Alert.alert('Export failed', describeError(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <ThemedText type="caption" themeColor="textSecondary">
        FOLLOWING · {feeds.length}
      </ThemedText>
      {feeds.length === 0 ? <ThemedText themeColor="textSecondary">You aren’t following anything yet. Add a feed from the Feeds tab.</ThemedText> : null}
      {feeds.length ? (
        <View style={[styles.group, { borderColor: theme.border, backgroundColor: theme.backgroundElement }]}>
          {feeds.map((f, i) => (
            <View key={f.id} style={[styles.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.border }]}>
              <View style={styles.flex}>
                <ThemedText numberOfLines={1}>{f.title}</ThemedText>
                <ThemedText type="caption" themeColor="textSecondary" numberOfLines={1}>
                  {f.kind === 'email' ? 'Newsletter' : (f.siteUrl ?? f.url ?? '').replace(/^https?:\/\/(www\.)?/, '')}
                  {f.lastFetchedAt ? ` · checked ${timeAgo(f.lastFetchedAt)} ago` : ''}
                </ThemedText>
                {f.lastError ? (
                  <ThemedText type="caption" themeColor="danger" numberOfLines={2}>
                    {f.lastError}
                  </ThemedText>
                ) : null}
              </View>
              <IconButton
                name="create-outline"
                label={`Rename ${f.title}`}
                onPress={() => {
                  setTitle(f.title);
                  setEditing(f);
                }}
              />
              <IconButton name="trash-outline" label={`Unfollow ${f.title}`} color={theme.danger} onPress={() => confirmRemove(f)} />
            </View>
          ))}
        </View>
      ) : null}

      {mailbox.enabled ? (
        <>
          <ThemedText type="caption" themeColor="textSecondary" style={styles.section}>
            NEWSLETTER ADDRESS
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            Subscribe to newsletters with this address and they arrive here as a feed.
          </ThemedText>
          {mailbox.address ? (
            <>
              <ThemedText selectable type="smallBold">
                {mailbox.address}
              </ThemedText>
              <View style={styles.inline}>
                <Button label="Copy" icon="copy-outline" kind="plain" onPress={() => void Clipboard.setStringAsync(mailbox.address!)} />
                <Button
                  label="New address"
                  kind="plain"
                  disabled={inbox.isPending}
                  onPress={() =>
                    Alert.alert('Get a new address?', 'Mail sent to the old address will be dropped.', [
                      { text: 'Cancel', style: 'cancel' },
                      { text: 'Replace', style: 'destructive', onPress: () => inbox.mutate(true) },
                    ])
                  }
                />
              </View>
            </>
          ) : (
            <Button label="Create address" onPress={() => inbox.mutate(false)} disabled={inbox.isPending} />
          )}
        </>
      ) : null}

      <ThemedText type="caption" themeColor="textSecondary" style={styles.section}>
        OPML
      </ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        Move subscriptions in from another reader, or take them with you.
      </ThemedText>
      <View style={styles.inline}>
        <Button label={busy === 'import' ? 'Importing…' : 'Import OPML'} icon="download-outline" kind="plain" disabled={busy !== null} onPress={runImport} />
        <Button label={busy === 'export' ? 'Exporting…' : 'Export OPML'} icon="share-outline" kind="plain" disabled={busy !== null || !feeds.length} onPress={runExport} />
      </View>

      <Sheet visible={editing != null} onClose={() => setEditing(null)} title="Rename feed">
        <Field value={title} onChangeText={setTitle} autoFocus maxLength={200} autoCapitalize="sentences" placeholder="Leave empty to use the feed's own title" onSubmitEditing={saveTitle} />
        <Button label={rename.isPending ? 'Saving…' : 'Save'} onPress={saveTitle} disabled={rename.isPending} />
      </Sheet>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: 2 },
  content: { padding: Spacing.three, gap: Spacing.two, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center', paddingBottom: Spacing.six },
  section: { marginTop: Spacing.four },
  group: { borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingLeft: Spacing.three, paddingRight: Spacing.two, paddingVertical: Spacing.two },
  inline: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
});
