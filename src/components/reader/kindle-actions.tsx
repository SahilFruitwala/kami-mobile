import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert } from 'react-native';

import { Button } from '@/components/ui';
import { useKindle, useSendToKindle } from '@/hooks/use-kindle';
import { describeExportError, notOnServer, shareEpub, sharePdf, sweepExports } from '@/lib/article-export';
import type { LocalItem } from '@/lib/db/items';
import { serverReady } from '@/lib/server-ready';

/** Send to Kindle, Save as EPUB (both made by the server) and Save as PDF (made on this device). */
export function KindleActions({ item, onClose }: { item: LocalItem; onClose: () => void }) {
  const kindle = useKindle();
  const send = useSendToKindle(item.id);
  const [busy, setBusy] = useState<'send' | 'epub' | 'pdf' | null>(null);
  useEffect(sweepExports, []);

  const run = async (what: 'send' | 'epub' | 'pdf', failed: string, work: () => Promise<void>) => {
    setBusy(what);
    try {
      const reason = what === 'pdf' ? null : await notOnServer(item.id);
      if (reason) Alert.alert('Not uploaded yet', reason);
      else await work();
    } catch (e) {
      Alert.alert(failed, describeExportError(e));
    } finally {
      setBusy(null);
    }
  };

  const sendToKindle = () =>
    run('send', 'Could not send to your Kindle', async () => {
      if (!kindle.data?.email) {
        onClose();
        router.push({ pathname: '/settings/kindle', params: { articleId: item.id } });
        return;
      }
      // A failure has already been reported by the hook. The toast shows behind this sheet, so close it.
      await send.mutateAsync().then(onClose, () => undefined);
    });

  return (
    <>
      {kindle.data?.enabled ? (
        <Button label={busy === 'send' ? 'Sending…' : 'Send to Kindle'} kind="plain" icon="tablet-portrait-outline" disabled={busy !== null} onPress={sendToKindle} />
      ) : null}
      {serverReady && !kindle.unsupported ? (
        <Button
          label={busy === 'epub' ? 'Preparing EPUB…' : 'Save as EPUB'}
          kind="plain"
          icon="book-outline"
          disabled={busy !== null}
          onPress={() => run('epub', 'Could not save the EPUB', () => shareEpub(item))}
        />
      ) : null}
      <Button
        label={busy === 'pdf' ? 'Preparing PDF…' : 'Save as PDF'}
        kind="plain"
        icon="document-text-outline"
        disabled={busy !== null}
        onPress={() => run('pdf', 'Could not save the PDF', () => sharePdf(item))}
      />
    </>
  );
}
