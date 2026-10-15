import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Chip, Sheet } from '@/components/ui';
import { PAPER_TONES, Spacing } from '@/constants/theme';
import { capitalize } from '@/lib/format';
import { FONT_SIZE, LINE_HEIGHTS, READER_FONT_IDS, READER_FONTS, usePrefs } from '@/lib/prefs';

/** Font, size, line height and paper tone for the reader (device prefs, applied live). */
export function TypographySheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const prefs = usePrefs((s) => s.prefs);
  const { setPrefs } = usePrefs.getState();
  return (
    <Sheet visible={visible} onClose={onClose} title="Typography">
      <View style={styles.rowWrap}>
        {READER_FONT_IDS.map((f) => (
          <Chip key={f} label={READER_FONTS[f].label} selected={prefs.font === f} onPress={() => setPrefs({ font: f })} />
        ))}
      </View>
      <View style={styles.rowWrap}>
        <Chip label="A−" onPress={() => setPrefs({ fontSize: Math.max(FONT_SIZE.min, prefs.fontSize - 1) })} />
        <ThemedText>{prefs.fontSize}pt</ThemedText>
        <Chip label="A+" onPress={() => setPrefs({ fontSize: Math.min(FONT_SIZE.max, prefs.fontSize + 1) })} />
        {LINE_HEIGHTS.map((l) => (
          <Chip key={l.value} label={l.label} selected={prefs.lineHeight === l.value} onPress={() => setPrefs({ lineHeight: l.value })} />
        ))}
      </View>
      <View style={styles.rowWrap}>
        {PAPER_TONES.map((p) => (
          <Chip key={p} label={capitalize(p)} selected={prefs.paper === p} onPress={() => setPrefs({ paper: p })} />
        ))}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  rowWrap: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.two },
});
