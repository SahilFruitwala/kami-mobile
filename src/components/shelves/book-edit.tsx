import { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { showToast } from '@/components/toast';
import { Button, Field, Sheet } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useShelfMutations } from '@/hooks/use-shelves';
import { describeError } from '@/lib/api/errors';
import type { BookRow } from '@/lib/api/types';

type Props = { visible: boolean; book: BookRow; onClose: () => void };

/** Fix a book's title, author, year, page count and synopsis (or fetch a missing synopsis from Open Library). */
export function BookEditSheet({ visible, book, onClose }: Props) {
  return (
    <Sheet visible={visible} onClose={onClose} title="Edit book">
      {visible ? <Fields book={book} onClose={onClose} /> : null}
    </Sheet>
  );
}

const toInt = (s: string) => {
  const n = Number.parseInt(s, 10);
  return Number.isFinite(n) ? n : null;
};

function Fields({ book, onClose }: { book: BookRow; onClose: () => void }) {
  const { bookEdit, fillOverview } = useShelfMutations();
  const [title, setTitle] = useState(book.title);
  const [author, setAuthor] = useState(book.author ?? '');
  const [year, setYear] = useState(book.publishYear != null ? String(book.publishYear) : '');
  const [pages, setPages] = useState(book.pageCount != null ? String(book.pageCount) : '');
  const [overview, setOverview] = useState(book.overview ?? '');

  const year_ = toInt(year);
  const pages_ = toInt(pages);
  const valid = title.trim().length > 0 && (year.trim() === '' || (year_ != null && year_ >= 1 && year_ <= 3000)) && (pages.trim() === '' || (pages_ != null && pages_ >= 1));

  const save = () =>
    bookEdit.mutate(
      { id: book.id, title: title.trim(), author: author.trim() || null, publishYear: year.trim() ? year_ : null, pageCount: pages.trim() ? pages_ : null, overview: overview.trim() || null },
      { onSuccess: onClose, onError: (e) => Alert.alert("Couldn't save", describeError(e)) },
    );

  const fetchOverview = () =>
    fillOverview.mutate(book.id, {
      onSuccess: (res) => {
        if (res.overview) {
          setOverview(res.overview);
          showToast('Synopsis added');
        } else showToast('Open Library has no synopsis for this book');
      },
      onError: (e) => Alert.alert("Couldn't look it up", describeError(e)),
    });

  return (
    <View style={styles.stack}>
      <Field autoCapitalize="words" placeholder="Title" value={title} onChangeText={setTitle} maxLength={300} />
      <Field autoCapitalize="words" placeholder="Author" value={author} onChangeText={setAuthor} maxLength={300} />
      <View style={styles.row}>
        <View style={styles.flex}>
          <Field keyboardType="number-pad" placeholder="Year" value={year} onChangeText={setYear} maxLength={4} />
        </View>
        <View style={styles.flex}>
          <Field keyboardType="number-pad" placeholder="Pages" value={pages} onChangeText={setPages} maxLength={6} />
        </View>
      </View>
      <Field autoCapitalize="sentences" placeholder="Synopsis" value={overview} onChangeText={setOverview} multiline maxLength={4000} style={styles.multiline} />
      {!overview.trim() ? <Button kind="plain" icon="cloud-download-outline" label={fillOverview.isPending ? 'Looking…' : 'Find synopsis on Open Library'} disabled={fillOverview.isPending} onPress={fetchOverview} /> : null}
      {!valid ? (
        <ThemedText type="caption" themeColor="danger">
          A title is needed; year and pages must be numbers.
        </ThemedText>
      ) : null}
      <Button label={bookEdit.isPending ? 'Saving…' : 'Save'} disabled={!valid || bookEdit.isPending} onPress={save} />
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: Spacing.two },
  row: { flexDirection: 'row', gap: Spacing.two },
  flex: { flex: 1 },
  multiline: { minHeight: 100, textAlignVertical: 'top' },
});
