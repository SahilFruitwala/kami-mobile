import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BarButton } from '@/components/reader/bar-button';
import type { ListenButton } from '@/components/reader/reader-header';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { usePrefs } from '@/lib/prefs';
import { READER_WIDTHS } from '@/lib/reader-width';

/** Room the dock takes above the bottom safe area; the page leaves it free after the last line. */
export const FOCUS_DOCK_SPACE = 88;

type Props = {
  percent: number;
  listen: ListenButton;
  onBack: () => void;
  onContents?: () => void;
  onExit: () => void;
};

/** The only controls in focus mode, floating over the page. */
export function FocusDock({ percent, listen, onBack, onContents, onExit }: Props) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const width = usePrefs((s) => s.prefs.columnWidth);
  const { setPrefs } = usePrefs.getState();
  return (
    <Animated.View
      entering={FadeIn.duration(160)}
      exiting={FadeOut.duration(120)}
      pointerEvents="box-none"
      style={[styles.root, { bottom: insets.bottom + Spacing.two }]}>
      <View style={[styles.dock, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
        <View style={styles.row}>
          <BarButton name="chevron-back" label="Back" onPress={onBack} />
          {onContents ? <BarButton name="list-outline" label="Contents" onPress={onContents} /> : null}
          <BarButton name={listen.icon} label={listen.label} active={listen.active} onPress={listen.onPress} />
          <BarButton
            name="contract-outline"
            label="Narrower column"
            disabled={width <= 0}
            onPress={() => setPrefs({ columnWidth: width - 1 })}
          />
          <BarButton
            name="expand-outline"
            label="Wider column"
            disabled={width >= READER_WIDTHS.length - 1}
            onPress={() => setPrefs({ columnWidth: width + 1 })}
          />
          <Pressable
            accessibilityRole="button"
            onPress={onExit}
            style={({ pressed }) => [styles.exit, { backgroundColor: theme.accent, opacity: pressed ? 0.7 : 1 }]}>
            <ThemedText type="smallBold" numberOfLines={1} style={{ color: theme.onAccent }}>
              Exit focus
            </ThemedText>
          </Pressable>
        </View>
        <ThemedText type="caption" themeColor="textSecondary" style={styles.hint}>
          {percent}% read · Tap the page to hide or show this
        </ThemedText>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { position: 'absolute', left: 0, right: 0, alignItems: 'center', paddingHorizontal: Spacing.two },
  dock: { maxWidth: '100%', padding: Spacing.one, borderRadius: Radius.xl, borderWidth: StyleSheet.hairlineWidth },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  exit: {
    flexShrink: 1,
    height: 44,
    marginLeft: Spacing.one,
    paddingHorizontal: 14,
    borderRadius: Radius.xl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hint: { textAlign: 'center', paddingVertical: Spacing.one },
});
