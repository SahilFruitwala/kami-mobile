import { FlatList, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Empty, Notice } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useFailedWrites, usePendingWrites } from '@/hooks/use-library';
import { useTheme } from '@/hooks/use-theme';
import { serverReady } from '@/lib/server-ready';
import { discardFailed, retryFailed, type FailedRow } from '@/lib/db/outbox';
import { timeAgo } from '@/lib/format';
import { describeOp } from '@/lib/sync/describe-op';
import { flushOutbox } from '@/lib/sync/outbox-runner';

const retry = async (seq?: number) => {
  await retryFailed(seq);
  void flushOutbox();
};

/** Writes the server rejected five times. Retry sends them again; Discard drops the change (the server copy wins). */
export default function SyncIssuesScreen() {
  const theme = useTheme();
  const { data: failed, error } = useFailedWrites();
  const { data: pending } = usePendingWrites();

  return (
    <FlatList
      style={{ backgroundColor: theme.background }}
      data={failed ?? []}
      keyExtractor={(r) => String(r.seq)}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ padding: Spacing.three, gap: Spacing.three, flexGrow: 1 }}
      ListHeaderComponent={
        <View style={{ gap: Spacing.three }}>
          {pending ? <Notice icon="cloud-upload-outline" text={`${pending} change${pending === 1 ? '' : 's'} waiting to sync`} /> : null}
          {failed?.length ? (
            <>
              <ThemedText themeColor="textSecondary">
                These changes could not be saved to your account. Retry sends them again; Discard keeps the version on the server.
              </ThemedText>
              <View style={{ flexDirection: 'row', gap: Spacing.two }}>
                <Button label="Retry all" onPress={() => void retry()} style={{ flex: 1 }} />
                <Button label="Discard all" kind="danger" onPress={() => void discardFailed()} style={{ flex: 1 }} />
              </View>
            </>
          ) : null}
        </View>
      }
      ListEmptyComponent={
        failed === undefined ? (
          <Empty icon="hourglass-outline" title={error ? 'Could not load sync issues' : 'Loading…'} hint={error?.message} />
        ) : (
          <Empty
            icon="checkmark-circle-outline"
            title="No sync issues"
            hint={
              !serverReady
                ? 'Sign-in is not set up in this build, so nothing is sent to an account.'
                : pending
                  ? 'Waiting changes will send when you are online.'
                  : 'Everything on this device is saved to your account.'
            }
          />
        )
      }
      renderItem={({ item }) => <IssueRow row={item} />}
    />
  );
}

function IssueRow({ row }: { row: FailedRow }) {
  const theme = useTheme();
  return (
    <View style={{ backgroundColor: theme.backgroundElement, borderRadius: 12, borderCurve: 'continuous', padding: Spacing.three, gap: Spacing.two }}>
      <ThemedText type="smallBold">{describeOp(row.op)}</ThemedText>
      {row.itemTitle ? (
        <ThemedText type="small" numberOfLines={2}>
          {row.itemTitle}
        </ThemedText>
      ) : null}
      {row.lastError ? (
        <ThemedText type="small" selectable themeColor="danger">
          {row.lastError}
        </ThemedText>
      ) : null}
      <ThemedText type="caption" themeColor="textSecondary">
        {row.attempts} attempt{row.attempts === 1 ? '' : 's'} · queued {timeAgo(row.createdAt)} ago
      </ThemedText>
      <View style={{ flexDirection: 'row', gap: Spacing.two }}>
        <Button label="Retry" kind="plain" onPress={() => void retry(row.seq)} style={{ flex: 1 }} />
        <Button label="Discard" kind="danger" onPress={() => void discardFailed(row.seq)} style={{ flex: 1 }} />
      </View>
    </View>
  );
}
