import { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';

import { CleanupReview } from '@/components/reader/cleanup-review';
import { ThemedText } from '@/components/themed-text';
import { showToast } from '@/components/toast';
import { Button, Chip, ChipRow, Notice, Sheet } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useArticleSummary, useAutoTag, useTidy } from '@/hooks/use-ai';
import { useFolders } from '@/hooks/use-library';
import { describeError } from '@/lib/api/errors';
import type { LocalItem } from '@/lib/db/items';
import { setFolder } from '@/lib/library-actions';

type Props = { visible: boolean; item: LocalItem; onClose: () => void };

/**
 * "Gist": the AI summary with key points and a folder suggestion, plus auto-tag and the clean-up
 * (Tidy) controls. Mounted per opening, so the summary is only requested when the sheet is open.
 */
export function GistSheet({ visible, item, onClose }: Props) {
  const [reviewing, setReviewing] = useState(false);
  const close = () => {
    setReviewing(false);
    onClose();
  };
  return (
    <Sheet visible={visible} onClose={close} title={reviewing ? 'Review the clean-up' : 'Gist'}>
      {visible ? <Gist item={item} reviewing={reviewing} onReview={setReviewing} /> : null}
    </Sheet>
  );
}

type GistProps = { item: LocalItem; /** Showing the clean-up review instead. */ reviewing: boolean; onReview: (on: boolean) => void };

function Gist({ item, reviewing, onReview }: GistProps) {
  const { data: folders = [] } = useFolders();
  const { query, summarize } = useArticleSummary(item.id, true);
  const autoTag = useAutoTag(item.id);
  const { tidy, restore } = useTidy(item.id);
  const summary = query.data ?? null;
  const suggested = summary?.folderId && summary.folderId !== item.folderId ? folders.find((f) => f.id === summary.folderId) : undefined;

  const fail = (title: string) => (e: unknown) => Alert.alert(title, describeError(e));

  const restored = () => {
    onReview(false);
    showToast('Original restored');
  };
  const restoreButton = (
    <Button
      label={restore.isPending ? 'Restoring…' : 'Restore original text'}
      kind="plain"
      icon="arrow-undo-outline"
      disabled={restore.isPending}
      onPress={() =>
        Alert.alert('Restore the original?', 'Puts back the article as it was saved, before the clean-up.', [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Restore',
            onPress: () => restore.mutate(undefined, { onSuccess: restored, onError: fail('Could not restore') }),
          },
        ])
      }
    />
  );

  if (reviewing) {
    return (
      <CleanupReview item={item} onBack={() => onReview(false)}>
        {restoreButton}
      </CleanupReview>
    );
  }

  return (
    <View style={styles.stack}>
      {query.isError ? <Notice icon="alert-circle-outline" text={describeError(query.error)} /> : null}

      {summary ? (
        <>
          {summary.stale ? <Notice icon="refresh-outline" text="The text changed since this summary. Summarize again to refresh it." /> : null}
          {summary.clipped ? <Notice icon="cut-outline" text="Made from the first part of this piece." /> : null}
          <ThemedText type="serif">{summary.tldr}</ThemedText>
          {summary.keyPoints.map((p, i) => (
            <View key={i} style={styles.point}>
              <ThemedText themeColor="textSecondary">•</ThemedText>
              <ThemedText style={styles.pointText}>{p}</ThemedText>
            </View>
          ))}
          {suggested ? (
            <Chip
              label={`File in “${suggested.name}”`}
              onPress={() => {
                void setFolder(item.id, suggested.id);
                showToast(`Filed in ${suggested.name}`);
              }}
            />
          ) : null}
          <Button
            label={summarize.isPending ? 'Reading…' : 'Summarize again'}
            kind="plain"
            icon="refresh-outline"
            disabled={summarize.isPending}
            onPress={() => summarize.mutate(undefined, { onError: fail('Could not summarize') })}
          />
        </>
      ) : query.isPending ? (
        <ThemedText themeColor="textSecondary">Loading…</ThemedText>
      ) : (
        <>
          <ThemedText themeColor="textSecondary">A short summary, the key points, and a folder to file it in.</ThemedText>
          <Button
            label={summarize.isPending ? 'Reading…' : 'Summarize'}
            icon="sparkles-outline"
            disabled={summarize.isPending}
            onPress={() => summarize.mutate(undefined, { onError: fail('Could not summarize') })}
          />
        </>
      )}

      <ChipRow flush>
        <Chip
          label={autoTag.isPending ? 'Tagging…' : 'Auto-tag'}
          onPress={() => {
            if (!autoTag.isPending) autoTag.mutate(undefined, { onError: fail('Could not tag') });
          }}
        />
        {item.tidyState === 'failed' || item.tidyState === 'pending' || item.tidyState === 'restored' ? (
          <Chip
            label={tidy.isPending ? 'Cleaning…' : item.tidyState === 'failed' ? 'Retry clean-up' : 'Clean up'}
            onPress={() => {
              if (!tidy.isPending)
                tidy.mutate(undefined, {
                  onSuccess: (r) => showToast(r.removed.length ? `Removed ${r.removed.length} block${r.removed.length === 1 ? '' : 's'}` : 'Nothing to remove'),
                  onError: fail('Could not clean up'),
                });
            }}
          />
        ) : null}
      </ChipRow>
      {autoTag.data ? <ThemedText type="caption" themeColor="textSecondary">Tags: {autoTag.data.tags.map((t) => `#${t}`).join(' ') || 'none'}</ThemedText> : null}

      {item.hasOriginal ? (
        <>
          <Button label="Review clean-up" kind="plain" icon="git-compare-outline" onPress={() => onReview(true)} />
          {restoreButton}
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: Spacing.three },
  point: { flexDirection: 'row', gap: Spacing.two },
  pointText: { flex: 1 },
});
