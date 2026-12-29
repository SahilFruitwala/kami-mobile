import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Chip, Field, Sheet } from '@/components/ui';
import { HIGHLIGHT_INKS, Spacing } from '@/constants/theme';
import { HIGHLIGHT_NOTE_MAX } from '@/lib/api/types';
import type { VaultSlip } from '@/lib/db/items';
import { capitalize } from '@/lib/format';

import { saveSlip } from './slip-actions';

/** Note and ink of one highlight. */
export function EditSheet({ slip, onClose }: { slip: VaultSlip | null; onClose: () => void }) {
  return (
    <Sheet visible={!!slip} onClose={onClose} title="Edit highlight">
      {slip ? <Editor slip={slip} onClose={onClose} /> : null}
    </Sheet>
  );
}

function Editor({ slip, onClose }: { slip: VaultSlip; onClose: () => void }) {
  const [color, setColor] = useState(slip.highlight.color);
  const [note, setNote] = useState(slip.highlight.note);
  const save = (change: { color: typeof color; note: string }) => {
    onClose();
    void saveSlip(slip, change);
  };
  return (
    <>
      <ThemedText type="small" themeColor="textSecondary" numberOfLines={3}>
        “{slip.highlight.text}”
      </ThemedText>
      <View style={styles.inks}>
        {HIGHLIGHT_INKS.map((c) => (
          <Chip key={c} label={capitalize(c)} selected={color === c} onPress={() => setColor(c)} />
        ))}
      </View>
      <Field
        accessibilityLabel="Note"
        placeholder="Add a note (optional)"
        value={note}
        onChangeText={setNote}
        maxLength={HIGHLIGHT_NOTE_MAX}
        multiline
        autoFocus={!slip.highlight.note}
        autoCapitalize="sentences"
        autoCorrect
      />
      <Button label="Save" onPress={() => save({ color, note })} />
      {slip.highlight.note ? <Button label="Delete note" kind="danger" onPress={() => save({ color, note: '' })} /> : null}
    </>
  );
}

const styles = StyleSheet.create({
  inks: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
});
