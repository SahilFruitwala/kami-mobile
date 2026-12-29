import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Sheet } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useShelfMutations } from '@/hooks/use-shelves';
import { describeError } from '@/lib/api/errors';
import type { PlaceDetail } from '@/lib/api/types';
import { changedFields } from '@/lib/changed-fields';
import { placeRecord } from '@/lib/places';

import { LabeledField, PlaceFields, type PlaceFieldValues } from './place-fields';

type Props = { visible: boolean; detail: PlaceDetail; onClose: () => void };

/** Edit a place's or restaurant's record; its status is changed on the page (web `PlaceEditDialog`). */
export function PlaceEditSheet({ visible, detail, onClose }: Props) {
  return (
    <Sheet visible={visible} onClose={onClose} title={`Edit ${detail.type}`}>
      {visible ? <Fields detail={detail} onClose={onClose} /> : null}
    </Sheet>
  );
}

function Fields({ detail, onClose }: { detail: PlaceDetail; onClose: () => void }) {
  const { placeEdit } = useShelfMutations();
  // As it was on opening: `detail` may be refetched while the form is open.
  const [{ item, type }] = useState(detail);
  const [title, setTitle] = useState(item.title);
  const [notes, setNotes] = useState(item.notes ?? '');
  const [link, setLink] = useState(item.link ?? '');
  const [imageUrl, setImageUrl] = useState(item.imageUrl ?? '');
  const [place, setPlace] = useState<PlaceFieldValues>({
    address: item.address ?? '',
    cuisine: 'cuisine' in item ? (item.cuisine ?? '') : '',
    price: item.price ?? '',
    rating: item.rating ?? '',
  });
  const [error, setError] = useState('');

  const save = () => {
    setError('');
    if (!title.trim()) return setError('It needs a name.');
    const fields = changedFields(placeRecord(item), placeRecord({ title, notes, link, imageUrl, ...place }));
    if (Object.keys(fields).length === 0) return onClose();
    placeEdit.mutate(
      { tab: type, id: item.id, fields },
      { onSuccess: onClose, onError: (e) => setError(describeError(e, `Couldn't save the ${type}.`)) },
    );
  };

  return (
    <View style={styles.stack}>
      <LabeledField label="Name" autoCapitalize="words" value={title} onChangeText={setTitle} maxLength={300} />
      <PlaceFields tab={type} values={place} onChange={(field, value) => setPlace((p) => ({ ...p, [field]: value }))} />
      <LabeledField label="Notes" autoCapitalize="sentences" value={notes} onChangeText={setNotes} multiline maxLength={2000} style={styles.multiline} />
      <LabeledField label="Link (optional)" keyboardType="url" placeholder="https://…" value={link} onChangeText={setLink} maxLength={2000} />
      <LabeledField label="Image URL (optional)" keyboardType="url" placeholder="https://…" value={imageUrl} onChangeText={setImageUrl} maxLength={2000} />
      {error ? (
        <ThemedText type="small" themeColor="danger" accessibilityRole="alert">
          {error}
        </ThemedText>
      ) : null}
      <Button label={placeEdit.isPending ? 'Saving…' : 'Save'} disabled={placeEdit.isPending} onPress={save} />
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: Spacing.three },
  multiline: { minHeight: 80, textAlignVertical: 'top' },
});
