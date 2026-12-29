import { StyleSheet, View } from 'react-native';

import { BarButton } from '@/components/reader/bar-button';
import { ThemedText } from '@/components/themed-text';
import { Chip, Sheet } from '@/components/ui';
import { PAPER_TONES, Spacing } from '@/constants/theme';
import { capitalize } from '@/lib/format';
import { FONT_SIZE, LINE_HEIGHTS, READER_FONT_IDS, READER_FONTS, usePrefs } from '@/lib/prefs';
import { READER_WIDTHS } from '@/lib/reader-width';

/** Font, size, line height, column width and paper tone for the reader (device prefs, applied live). */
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
      </View>
      <View style={styles.rowWrap}>
        {LINE_HEIGHTS.map((l) => (
          <Chip key={l.value} label={l.label} selected={prefs.lineHeight === l.value} onPress={() => setPrefs({ lineHeight: l.value })} />
        ))}
      </View>
      <View style={styles.widthRow}>
        <ThemedText style={styles.widthLabel}>Column width</ThemedText>
        <BarButton
          name="remove-outline"
          label="Narrower column"
          disabled={prefs.columnWidth <= 0}
          onPress={() => setPrefs({ columnWidth: prefs.columnWidth - 1 })}
        />
        <ThemedText style={styles.widthValue}>{READER_WIDTHS[prefs.columnWidth].label}</ThemedText>
        <BarButton
          name="add-outline"
          label="Wider column"
          disabled={prefs.columnWidth >= READER_WIDTHS.length - 1}
          onPress={() => setPrefs({ columnWidth: prefs.columnWidth + 1 })}
        />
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
  widthRow: { flexDirection: 'row', alignItems: 'center' },
  widthLabel: { flex: 1 },
  widthValue: { minWidth: 72, textAlign: 'center' },
});
