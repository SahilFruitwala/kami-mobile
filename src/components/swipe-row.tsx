import Ionicons from '@expo/vector-icons/Ionicons';
import { useRef, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import ReanimatedSwipeable, { SwipeDirection, type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';

import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

import { ThemedText } from './themed-text';
import type { IconName } from './ui';

type Action = { icon: IconName; label: string; color: string; onAction: () => void };

/**
 * A row with one full-swipe action per side (DESIGN §5: swipe right = favourite, left = archive).
 * Swiping past the threshold runs the action and springs back.
 */
export function SwipeRow({
  left,
  right,
  enabled = true,
  onSwipeStart,
  children,
}: {
  left?: Action;
  right?: Action;
  enabled?: boolean;
  /** Lets the row ignore the tap that can end a swipe (mouse release on web). */
  onSwipeStart?: () => void;
  children: ReactNode;
}) {
  const theme = useTheme();
  const ref = useRef<SwipeableMethods>(null);
  const panel = (a: Action, align: 'flex-start' | 'flex-end') => (
    <View style={[styles.panel, { backgroundColor: a.color, alignItems: align }]}>
      <View style={styles.inner}>
        <Ionicons name={a.icon} size={22} color={theme.onAccent} />
        <ThemedText type="caption" style={[styles.label, { color: theme.onAccent }]}>
          {a.label}
        </ThemedText>
      </View>
    </View>
  );
  return (
    <ReanimatedSwipeable
      ref={ref}
      enabled={enabled}
      friction={1.6}
      leftThreshold={72}
      rightThreshold={72}
      overshootFriction={8}
      onSwipeableOpenStartDrag={onSwipeStart}
      onSwipeableWillOpen={onSwipeStart}
      renderLeftActions={left ? () => panel(left, 'flex-start') : undefined}
      renderRightActions={right ? () => panel(right, 'flex-end') : undefined}
      onSwipeableOpen={(direction) => {
        // Opening to the right reveals the left panel.
        (direction === SwipeDirection.RIGHT ? left : right)?.onAction();
        ref.current?.close();
      }}>
      {children}
    </ReanimatedSwipeable>
  );
}

const styles = StyleSheet.create({
  panel: { flex: 1, justifyContent: 'center', paddingHorizontal: Spacing.four },
  inner: { alignItems: 'center', gap: 2, width: 88 },
  label: { fontWeight: '600' },
});
