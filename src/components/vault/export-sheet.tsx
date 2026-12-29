import { useState } from 'react';
import { Alert } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Sheet } from '@/components/ui';
import { describeError } from '@/lib/api/errors';
import type { VaultSlip } from '@/lib/db/items';
import { shareFile } from '@/lib/export';
import { plural } from '@/lib/format';
import { slipsToCsv, slipsToMarkdown } from '@/lib/vault';

type Props = { visible: boolean; slips: readonly VaultSlip[]; filtered: boolean; onClose: () => void };

/** Share the highlights in the list, in its order, as a file. */
export function ExportSheet({ visible, slips, filtered, onClose }: Props) {
  const [busy, setBusy] = useState(false);
  const run = async (share: () => Promise<void>) => {
    setBusy(true);
    try {
      // The share sheet opens over this one, so this closes after it.
      await share();
      onClose();
    } catch (e) {
      Alert.alert('Export failed', describeError(e, 'Please try again.'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet visible={visible} onClose={onClose} title="Export highlights">
      <ThemedText type="small" themeColor="textSecondary">
        {plural(slips.length, 'slip')}
        {filtered ? ', only those that match your filters.' : ', your whole vault.'}
      </ThemedText>
      <Button
        label="Markdown"
        icon="document-text-outline"
        disabled={busy}
        onPress={() => void run(() => shareFile('highlight-vault.md', slipsToMarkdown(slips), 'text/markdown', 'net.daringfireball.markdown'))}
      />
      <Button
        label="CSV"
        kind="plain"
        icon="grid-outline"
        disabled={busy}
        onPress={() => void run(() => shareFile('highlight-vault.csv', slipsToCsv(slips), 'text/csv', 'public.comma-separated-values-text'))}
      />
    </Sheet>
  );
}
