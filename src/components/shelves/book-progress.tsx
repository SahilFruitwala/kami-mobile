import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Chip, Field } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useBookPageCount, useShelfMutations } from '@/hooks/use-shelves';
import { useTheme } from '@/hooks/use-theme';
import { describeError } from '@/lib/api/errors';
import type { BookRow } from '@/lib/api/types';

import { ShelfBar } from './shelf-bar';

/** Page or percent progress for a book, with steppers and a one-time page-count lookup. */
export function BookProgress({ book, shared = false }: { book: BookRow; shared?: boolean }) {
  const theme = useTheme();
  const { bookProgress } = useShelfMutations(shared);
  const lookup = useBookPageCount(book.id, book.pageCount == null);
  const [mode, setMode] = useState<'pages' | 'percent'>(book.pageCount ? 'pages' : 'percent');
  const [page, setPage] = useState(book.currentPage != null ? String(book.currentPage) : '');
  const [total, setTotal] = useState(book.pageCount != null ? String(book.pageCount) : '');
  const [pct, setPct] = useState(String(book.progressPercent));
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);

  const pageNum = parseInt(page, 10);
  const totalNum = parseInt(total, 10);
  const pctNum = parseInt(pct, 10);
  const preview =
    mode === 'pages'
      ? Number.isFinite(pageNum) && totalNum > 0
        ? Math.min(100, Math.round((pageNum / totalNum) * 100))
        : book.progressPercent
      : Number.isFinite(pctNum)
        ? Math.min(100, Math.max(0, pctNum))
        : book.progressPercent;

  const summary =
    book.currentPage != null && book.pageCount
      ? `Page ${book.currentPage} of ${book.pageCount} · ${book.progressPercent}%`
      : book.progressPercent > 0
        ? `${book.progressPercent}%`
        : 'Not started';

  const save = () => {
    const err = (text: string) => setMessage({ text, error: true });
    let data: Parameters<typeof bookProgress.mutate>[0];
    if (mode === 'pages') {
      if (!(totalNum > 0)) return err('Enter how many pages the book has.');
      if (!Number.isFinite(pageNum) || pageNum < 0) return err("Enter the page you're on.");
      if (pageNum > totalNum) return err(`The book only has ${totalNum} pages.`);
      data = { id: book.id, mode, currentPage: pageNum, pageCount: totalNum };
    } else {
      if (!Number.isFinite(pctNum) || pctNum < 0 || pctNum > 100) return err('Enter a percent from 0 to 100.');
      data = { id: book.id, mode, percent: pctNum };
    }
    setMessage(null);
    bookProgress.mutate(data, {
      onSuccess: (res) =>
        setMessage({
          text: res.status === 'done' ? 'Finished — marked read' : res.percent === 0 ? 'Progress cleared' : `Saved · ${res.percent}%`,
          error: false,
        }),
      onError: (e) => err(describeError(e, "Couldn't save progress.")),
    });
  };

  const step = (d: number) => {
    if (mode === 'pages') setPage(String(Math.max(0, Math.min(totalNum > 0 ? totalNum : Infinity, (Number.isFinite(pageNum) ? pageNum : 0) + d))));
    else setPct(String(Math.max(0, Math.min(100, (Number.isFinite(pctNum) ? pctNum : 0) + d))));
  };

  return (
    <View style={[styles.card, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
      <View style={styles.cardHead}>
        <ThemedText type="caption" themeColor="textSecondary">
          PROGRESS · {summary.toUpperCase()}
        </ThemedText>
      </View>
      <View style={styles.wrap}>
        <Chip label="Pages" selected={mode === 'pages'} onPress={() => setMode('pages')} />
        <Chip label="Percent" selected={mode === 'percent'} onPress={() => setMode('percent')} />
      </View>
      <ShelfBar pct={preview} />
      <View style={styles.stepper}>
        {(mode === 'pages' ? [-10, -1, 1, 10] : [-10, -5, 5, 10]).map((d) => (
          <Button key={d} kind="plain" label={d > 0 ? `+${d}` : `${d}`} onPress={() => step(d)} style={styles.flex} />
        ))}
      </View>
      {mode === 'pages' ? (
        <View style={styles.inline}>
          <Field placeholder="Page" keyboardType="number-pad" value={page} onChangeText={setPage} style={styles.flex} accessibilityLabel="Current page" />
          <ThemedText themeColor="textSecondary">of</ThemedText>
          <Field
            placeholder={lookup.isFetching ? '…' : 'Pages'}
            keyboardType="number-pad"
            value={total}
            onChangeText={setTotal}
            style={styles.flex}
            accessibilityLabel="Page count"
          />
        </View>
      ) : (
        <View style={styles.inline}>
          <Field placeholder="0" keyboardType="number-pad" value={pct} onChangeText={setPct} style={styles.flex} accessibilityLabel="Percent read" />
          <ThemedText themeColor="textSecondary">%</ThemedText>
        </View>
      )}
      <Button label={bookProgress.isPending ? 'Saving…' : 'Save progress'} onPress={save} disabled={bookProgress.isPending} />
      {mode === 'pages' && book.pageCount == null && !total && lookup.isFetched && !lookup.data?.pageCount ? (
        <ThemedText type="small" themeColor="textSecondary">
          Open Library doesn’t list a page count for this book — enter it from your copy.
        </ThemedText>
      ) : null}
      {message ? (
        <ThemedText type="small" themeColor={message.error ? 'danger' : 'textSecondary'}>
          {message.text}
        </ThemedText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  inline: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  card: { borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, padding: Spacing.three, gap: Spacing.three },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.two },
  stepper: { flexDirection: 'row', gap: Spacing.two },
});
