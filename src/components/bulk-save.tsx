import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useEffect } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Chip, Field, ProgressBar } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { retryFailed, saveInBulk } from '@/hooks/use-bulk-save';
import { useFolders, useTags } from '@/hooks/use-library';
import { useTheme } from '@/hooks/use-theme';
import { cleanTags, retryable, summarize, type BulkOutcome } from '@/lib/bulk-save';
import { dismissBulkResults, setBulkFolder, setBulkTags, useBulkSaveStore } from '@/lib/bulk-save-store';
import { plural } from '@/lib/format';
import { BULK_LIMIT } from '@/lib/library-actions';

const MAX_SUGGESTED = 8;
const MAX_LISTED = 8;

const withoutScheme = (url: string) => url.replace(/^https?:\/\/(www\.)?/, '');

function Label({ children }: { children: string }) {
  return (
    <ThemedText type="caption" themeColor="textSecondary" accessibilityRole="header">
      {children}
    </ThemedText>
  );
}

/** Folder and tags for every new article. Folders are picked here, and made in Folders & tags. */
function TargetFields() {
  const { data: folders } = useFolders();
  const { data: tags } = useTags();
  const folderId = useBulkSaveStore((s) => s.folderId);
  const tagText = useBulkSaveStore((s) => s.tagText);

  // A folder deleted meanwhile must not stay chosen unseen.
  const gone = !!folderId && !!folders && !folders.some((f) => f.id === folderId);
  useEffect(() => {
    if (gone) setBulkFolder(null);
  }, [gone]);

  const suggested = [...(tags ?? [])].sort((a, b) => b.count - a.count).slice(0, MAX_SUGGESTED);
  const chosen = cleanTags(tagText.split(','));
  const has = (tag: string) => chosen.some((t) => t.toLowerCase() === tag.toLowerCase());
  const toggle = (tag: string) =>
    setBulkTags((has(tag) ? chosen.filter((t) => t.toLowerCase() !== tag.toLowerCase()) : [...chosen, tag]).join(', '));

  return (
    <>
      {folders?.length ? (
        <View style={styles.section}>
          <Label>FOLDER</Label>
          <View style={styles.wrap}>
            <Chip label="No folder" selected={!folderId} onPress={() => setBulkFolder(null)} />
            {folders.map((f) => (
              <Chip key={f.id} label={f.name} selected={folderId === f.id} onPress={() => setBulkFolder(f.id)} />
            ))}
          </View>
        </View>
      ) : null}
      <View style={styles.section}>
        <Label>TAGS</Label>
        <Field accessibilityLabel="Tags" placeholder="Separate with commas" value={tagText} onChangeText={setBulkTags} />
        {suggested.length ? (
          <View style={styles.wrap}>
            {suggested.map(({ tag }) => (
              <Chip key={tag} label={tag} selected={has(tag)} onPress={() => toggle(tag)} />
            ))}
          </View>
        ) : null}
      </View>
    </>
  );
}

/** Several links were pasted: what was found, where to put them, and Save. */
export function BulkSaveForm({ links, onStart }: { links: string[]; onStart: () => void }) {
  const urls = links.slice(0, BULK_LIMIT);
  const leftOut = links.length - urls.length;
  return (
    <>
      <View style={styles.section}>
        <ThemedText type="small" themeColor="textSecondary" accessibilityLiveRegion="polite">
          {plural(urls.length, 'link')} ready
          {leftOut > 0 ? `. ${leftOut} more left out: ${BULK_LIMIT} is the most at once.` : ''}
        </ThemedText>
        {urls.slice(0, MAX_LISTED).map((url) => (
          <ThemedText key={url} type="caption" themeColor="textSecondary" numberOfLines={1}>
            {withoutScheme(url)}
          </ThemedText>
        ))}
        {urls.length > MAX_LISTED ? (
          <ThemedText type="caption" themeColor="textSecondary">
            …and {urls.length - MAX_LISTED} more
          </ThemedText>
        ) : null}
      </View>
      <TargetFields />
      <Button
        label={`Save ${plural(urls.length, 'link')}`}
        icon="link-outline"
        onPress={() => {
          saveInBulk(urls);
          onStart();
        }}
      />
    </>
  );
}

/** The bulk save under way, or what it ended with. */
export function BulkSaveRun() {
  const { done, total } = useBulkSaveStore((s) => s.progress);
  const outcomes = useBulkSaveStore((s) => s.outcomes);
  if (outcomes) return <Results outcomes={outcomes} />;
  return (
    <>
      <ThemedText type="title">Saving {plural(total, 'link')}…</ThemedText>
      <ProgressBar value={total ? done / total : 0} height={4} />
      <ThemedText themeColor="textSecondary" accessibilityLiveRegion="polite">
        Reading the pages… {done}/{total}. You can close this; saving goes on.
      </ThemedText>
      <Button label="Close" kind="plain" onPress={() => router.back()} />
    </>
  );
}

const GROUPS: { status: BulkOutcome['status']; title: string; hint?: string }[] = [
  { status: 'failed', title: 'Not saved' },
  {
    status: 'kept',
    title: 'Saved offline',
    hint: "They are in your library now. KAMI sends them and gets their text when you're back online.",
  },
  {
    status: 'unread',
    title: 'Saved without text',
    hint: 'KAMI tries again when you open them. For a page you have to sign in to, use the KAMI button or bookmarklet in a browser, on the page itself.',
  },
  { status: 'already', title: 'Already in your library', hint: 'Left as they were, with their own folder and tags.' },
];

/** What happened to each link, with the failed ones ready to send again. */
function Results({ outcomes }: { outcomes: BulkOutcome[] }) {
  const theme = useTheme();
  const again = retryable(outcomes).length;
  const summary = summarize(outcomes);
  // The button that was pressed is gone, so read out the answer.
  useEffect(() => AccessibilityInfo.announceForAccessibility(summary), [summary]);

  return (
    <>
      <ThemedText type="heading" accessibilityRole="header">
        {summary}
      </ThemedText>
      {again > 0 ? (
        // Above the lists, so Retry isn't fifty rows away.
        <>
          <TargetFields />
          <Button label={`Retry failed (${again})`} icon="refresh" onPress={retryFailed} />
        </>
      ) : null}
      {GROUPS.map(({ status, title, hint }) => {
        const rows = outcomes.filter((o) => o.status === status);
        if (!rows.length) return null;
        return (
          <View key={status} style={styles.section}>
            <Label>{`${title} (${rows.length})`}</Label>
            {hint ? (
              <ThemedText type="small" themeColor="textSecondary">
                {hint}
              </ThemedText>
            ) : null}
            <View style={[styles.group, { backgroundColor: theme.backgroundElement }]}>
              {rows.map((row, i) => (
                <Pressable
                  key={row.url}
                  accessibilityRole="link"
                  onPress={() => void WebBrowser.openBrowserAsync(row.url)}
                  style={({ pressed }) => [
                    styles.row,
                    i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.border },
                    pressed && { backgroundColor: theme.backgroundSelected },
                  ]}>
                  <ThemedText type="small" numberOfLines={1}>
                    {withoutScheme(row.url)}
                  </ThemedText>
                  {row.reason ? (
                    <ThemedText type="small" themeColor={status === 'failed' ? 'danger' : 'textSecondary'}>
                      {row.reason}
                    </ThemedText>
                  ) : null}
                </Pressable>
              ))}
            </View>
          </View>
        );
      })}
      <Button
        label="Done"
        kind={again > 0 ? 'plain' : 'primary'}
        onPress={() => {
          router.back();
          dismissBulkResults();
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  section: { gap: Spacing.two },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  group: { borderRadius: Radius.lg, borderCurve: 'continuous', overflow: 'hidden' },
  row: { minHeight: 48, justifyContent: 'center', paddingHorizontal: Spacing.three, paddingVertical: Spacing.two },
});
