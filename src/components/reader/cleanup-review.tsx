import { useQuery } from '@tanstack/react-query';
import { useMemo, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Chip, ChipRow, Notice } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { aiKeys } from '@/hooks/use-ai';
import { useTheme } from '@/hooks/use-theme';
import { aiApi } from '@/lib/api/ai';
import { describeError } from '@/lib/api/errors';
import { compareCopies, type CopyBlock } from '@/lib/compare-copies';
import type { LocalItem } from '@/lib/db/items';
import { plural } from '@/lib/format';

type Props = { item: LocalItem; onBack: () => void; /** The Restore button. */ children: ReactNode };

/**
 * What the clean-up took out, or the whole original with those parts struck through (web: "Review the
 * clean-up"). The original is only on the server, so this needs a connection.
 */
export function CleanupReview({ item, onBack, children }: Props) {
  const [whole, setWhole] = useState(false);
  // Not kept: the next clean-up may start from another original.
  const original = useQuery({ queryKey: [...aiKeys.all, 'original', item.id], queryFn: () => aiApi.original(item.id), staleTime: 0, gcTime: 0 });
  const originalHtml = original.data?.originalHtml;
  const compared = useMemo(
    () => (originalHtml === undefined ? null : compareCopies(originalHtml, item.contentHtml, item.url)),
    [originalHtml, item.contentHtml, item.url],
  );
  const removed = compared?.blocks.filter((b) => b.removed) ?? [];

  return (
    <>
      <ThemedText themeColor="textSecondary">
        Ads, sponsor slots and footers were removed from this copy. Keep the cleaned copy, or restore the original.
      </ThemedText>
      {compared ? (
        <>
          <ChipRow flush>
            <Chip label="What was removed" selected={!whole} onPress={() => setWhole(false)} />
            <Chip label="Original copy" selected={whole} onPress={() => setWhole(true)} />
          </ChipRow>
          {whole ? (
            <Blocks blocks={compared.blocks} strike />
          ) : removed.length ? (
            <Blocks blocks={removed} />
          ) : (
            <ThemedText themeColor="textSecondary">No text was removed.</ThemedText>
          )}
          {compared.pictures ? <Notice icon="image-outline" text={`${plural(compared.pictures, 'picture')} removed too.`} /> : null}
        </>
      ) : original.isError || original.isPaused ? (
        <>
          <Notice icon="alert-circle-outline" text={original.isError ? describeError(original.error) : "You're offline. The original copy is on the KAMI server."} />
          <Button label="Try again" kind="plain" icon="refresh-outline" onPress={() => void original.refetch()} />
        </>
      ) : (
        <ThemedText themeColor="textSecondary">Loading the original copy…</ThemedText>
      )}
      <Button label="Keep cleaned copy" onPress={onBack} />
      {children}
    </>
  );
}

function Blocks({ blocks, strike }: { blocks: CopyBlock[]; /** Cross out the removed ones. */ strike?: boolean }) {
  const theme = useTheme();
  return (
    <View style={[styles.copy, { backgroundColor: theme.backgroundElement }]}>
      {blocks.map((b, i) => {
        const out = strike && b.removed;
        return (
          <ThemedText
            key={i}
            type={b.heading ? 'smallBold' : 'small'}
            themeColor={out ? 'textSecondary' : 'text'}
            accessibilityLabel={out ? `Removed: ${b.text}` : undefined}
            style={out && styles.out}>
            {b.text}
          </ThemedText>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  copy: { gap: Spacing.two, padding: Spacing.three, borderRadius: Radius.lg, borderCurve: 'continuous' },
  out: { textDecorationLine: 'line-through' },
});
