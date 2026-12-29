import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ProgressBar } from '@/components/ui';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { close, skip, toggle, useNarrationStore } from '@/lib/narration/player';

import { MINI_PLAYER_HEIGHT } from './use-mini-player';

/** What is being listened to, wherever you are in the app. Takes its own room in the layout, so it covers nothing. */
export function MiniPlayer({ bottomInset = 0 }: { bottomInset?: number }) {
  const theme = useTheme();
  const { articleId, title, playing, loading, time, duration } = useNarrationStore();
  if (!articleId) return null;
  return (
    <View
      accessibilityLabel="Now playing"
      style={{ height: MINI_PLAYER_HEIGHT + bottomInset, paddingBottom: bottomInset, backgroundColor: theme.backgroundElement }}>
      <ProgressBar value={duration > 0 ? time / duration : 0} height={2} />
      <View style={styles.row}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Open article: ${title}`}
          onPress={() => router.push({ pathname: '/article/[id]', params: { id: articleId } })}
          style={({ pressed }) => [styles.title, pressed && styles.pressed]}>
          <ThemedText type="smallBold" numberOfLines={1} maxFontSizeMultiplier={1.4}>
            {title}
          </ThemedText>
        </Pressable>
        <Control name="play-back-outline" label="Back 15 seconds" disabled={loading} onPress={() => skip(-15)} />
        <Control
          name={loading && !playing ? 'hourglass-outline' : playing ? 'pause' : 'play'}
          label={playing ? 'Pause' : 'Play'}
          color={theme.accent}
          disabled={loading && !playing}
          onPress={toggle}
        />
        <Control name="play-forward-outline" label="Forward 30 seconds" disabled={loading} onPress={() => skip(30)} />
        <Control name="close" label="Close player" color={theme.textSecondary} onPress={close} />
      </View>
    </View>
  );
}

type ControlProps = { name: keyof typeof Ionicons.glyphMap; label: string; color?: string; disabled?: boolean; onPress: () => void };

function Control({ name, label, color, disabled, onPress }: ControlProps) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.control, (pressed || disabled) && styles.pressed]}>
      <Ionicons name={name} size={22} color={color ?? theme.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flex: 1, flexDirection: 'row', alignItems: 'center', width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center', paddingRight: Spacing.one },
  title: { flex: 1, minHeight: 44, justifyContent: 'center', paddingHorizontal: Spacing.three },
  control: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.5 },
});
