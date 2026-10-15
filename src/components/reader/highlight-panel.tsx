import { Pressable, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Animated, { SlideInDown, SlideOutDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Button, Field, IconButton } from '@/components/ui';
import { HIGHLIGHT_INKS, HighlightSwatches, Spacing, type HighlightColor } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { HIGHLIGHT_NOTE_MAX } from '@/lib/api/types';
import { capitalize } from '@/lib/format';

type Props = {
  /** The text being highlighted (a fresh selection, or the highlight being edited). */
  quote: string;
  /** Editing an existing highlight (vs. inking a new selection). */
  editing: boolean;
  /** The ink shown as selected. */
  ink: HighlightColor;
  note: string;
  /** True when an existing highlight already had a note (don't steal focus to it). */
  hasNote: boolean;
  noteOpen: boolean;
  onNoteChange: (note: string) => void;
  onToggleNote: () => void;
  onInk: (ink: HighlightColor) => void;
  onSaveNote: () => void;
  onCopy: () => void;
  onRemove: () => void;
  onClose: () => void;
  onLayout: (e: LayoutChangeEvent) => void;
  /** AI passage actions, shown only when AI is on: ask about the passage, or draft a note for it. */
  ai?: { onAsk: () => void; onDraftNote: () => void; drafting: boolean };
};

/** Native panel under the page: pick an ink, add a note, copy or remove. Colours follow the paper (ThemeOverride). */
export function HighlightPanel(p: Props) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Animated.View
      entering={SlideInDown.duration(220)}
      exiting={SlideOutDown.duration(160)}
      onLayout={p.onLayout}
      style={[styles.panel, { backgroundColor: theme.backgroundElement, borderTopColor: theme.border, paddingBottom: insets.bottom + Spacing.three }]}>
      <View style={styles.head}>
        <ThemedText type="smallBold">{p.editing ? 'Highlight' : 'Highlight selection'}</ThemedText>
        <IconButton name="close" label="Cancel" color={theme.textSecondary} onPress={p.onClose} />
      </View>
      <ThemedText numberOfLines={3} themeColor="textSecondary" style={styles.quote}>
        “{p.quote}”
      </ThemedText>
      <View style={styles.inkRow}>
        {HIGHLIGHT_INKS.map((c) => {
          const on = p.ink === c;
          return (
            <Pressable
              key={c}
              accessibilityRole="button"
              accessibilityLabel={p.editing ? `Change to ${c}` : `Highlight in ${c}`}
              accessibilityState={{ selected: on }}
              onPress={() => p.onInk(c)}
              style={({ pressed }) => [
                styles.ink,
                { borderColor: on ? theme.text : theme.border, backgroundColor: theme.background, opacity: pressed ? 0.6 : 1 },
              ]}>
              <View style={[styles.inkDot, { backgroundColor: HighlightSwatches[c] }]} />
              <ThemedText type="small">{capitalize(c)}</ThemedText>
            </Pressable>
          );
        })}
      </View>
      <View style={styles.tools}>
        <IconButton name={p.noteOpen ? 'create' : 'create-outline'} label="Note" onPress={p.onToggleNote} />
        <IconButton name="copy-outline" label="Copy" onPress={p.onCopy} />
        {p.ai ? (
          <>
            <IconButton name="chatbubble-ellipses-outline" label="Ask about this passage" onPress={p.ai.onAsk} />
            <IconButton name={p.ai.drafting ? 'hourglass-outline' : 'sparkles-outline'} label="Draft a note with AI" onPress={p.ai.onDraftNote} />
          </>
        ) : null}
        {p.editing ? <IconButton name="trash-outline" label="Remove highlight" color={theme.danger} onPress={p.onRemove} /> : null}
      </View>
      {p.noteOpen ? (
        <View style={styles.noteRow}>
          <Field
            placeholder="Add a note (optional)"
            value={p.note}
            onChangeText={p.onNoteChange}
            maxLength={HIGHLIGHT_NOTE_MAX}
            multiline
            autoFocus={!p.hasNote}
            style={styles.flex}
          />
          {p.editing ? <Button label="Save" onPress={p.onSaveNote} /> : null}
        </View>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  panel: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.two,
    gap: Spacing.two,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
  },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  quote: { fontSize: 15, lineHeight: 21, fontStyle: 'italic' },
  inkRow: { flexDirection: 'row', gap: Spacing.two },
  ink: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1.5,
  },
  inkDot: { width: 16, height: 16, borderRadius: 8 },
  tools: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  noteRow: { flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.two },
});
