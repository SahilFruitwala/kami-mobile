import { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown, FadeOutDown, ReduceMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { create } from 'zustand';

import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

import { MINI_PLAYER_HEIGHT, useMiniPlayerPlace } from './player/use-mini-player';
import { ThemedText } from './themed-text';

type Toast = { id: number; message: string; action?: { label: string; onPress: () => void } };

const useToasts = create<{ toast: Toast | null }>(() => ({ toast: null }));
let nextId = 1;

/** Show a short message at the bottom of the screen, optionally with one action (e.g. Undo). Replaces any toast showing. */
export function showToast(message: string, action?: Toast['action']) {
  useToasts.setState({ toast: { id: nextId++, message, action } });
}

export function hideToast() {
  useToasts.setState({ toast: null });
}

const DURATION = 4500;
// Honour the system "reduce motion" setting: the toast then simply appears and disappears.
const entering = FadeInDown.duration(220).reduceMotion(ReduceMotion.System);
const exiting = FadeOutDown.duration(160).reduceMotion(ReduceMotion.System);

/** Mount once near the root. */
export function Toaster() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const toast = useToasts((s) => s.toast);
  // The usual gap clears the tab bar, or a mini player at the bottom, but not one on top of the other.
  const miniPlayer = useMiniPlayerPlace() === 'tabs' ? MINI_PLAYER_HEIGHT : 0;

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => {
      if (useToasts.getState().toast?.id === toast.id) hideToast();
    }, DURATION);
    return () => clearTimeout(t);
  }, [toast]);

  return (
    <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, styles.root, { paddingBottom: insets.bottom + 64 + miniPlayer }]}>
      {toast ? (
        <Animated.View
          key={toast.id}
          entering={entering}
          exiting={exiting}
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          style={[styles.toast, { backgroundColor: theme.text }]}>
          <ThemedText type="small" style={[styles.message, { color: theme.background }]} numberOfLines={2}>
            {toast.message}
          </ThemedText>
          {toast.action ? (
            <Pressable
              accessibilityRole="button"
              hitSlop={10}
              onPress={() => {
                hideToast();
                toast.action?.onPress();
              }}
              style={({ pressed }) => [styles.action, pressed && { opacity: 0.6 }]}>
              <ThemedText type="smallBold" style={{ color: theme.background }}>
                {toast.action.label}
              </ThemedText>
            </Pressable>
          ) : null}
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { justifyContent: 'flex-end', alignItems: 'center', paddingHorizontal: Spacing.three },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    width: '100%',
    maxWidth: MaxContentWidth,
    minHeight: 48,
    paddingLeft: Spacing.three,
    paddingRight: Spacing.two,
    paddingVertical: Spacing.two,
    borderRadius: 14,
    boxShadow: '0 6px 20px rgba(0, 0, 0, 0.18)',
  },
  message: { flex: 1 },
  action: { paddingHorizontal: Spacing.two, paddingVertical: Spacing.one, minHeight: 32, justifyContent: 'center' },
});
