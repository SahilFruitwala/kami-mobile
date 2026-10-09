import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/** Placeholder rows shaped like `ArticleRow`, shown while the list loads. Pulses unless reduce motion is on. */
export function ArticleRowSkeleton({ rows = 6 }: { rows?: number }) {
  const theme = useTheme();
  const reduceMotion = useReducedMotion();
  const opacity = useSharedValue(1);

  useEffect(() => {
    if (reduceMotion) return;
    opacity.set(withRepeat(withTiming(0.45, { duration: 800 }), -1, true));
  }, [reduceMotion, opacity]);

  const pulse = useAnimatedStyle(() => ({ opacity: opacity.get() }));
  const bar = { backgroundColor: theme.backgroundElement };

  return (
    <Animated.View style={pulse} accessibilityLabel="Loading articles" accessibilityRole="progressbar">
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} style={[styles.row, { borderBottomColor: theme.border }]}>
          <View style={[styles.title, bar, { width: `${85 - (i % 3) * 15}%` }]} />
          <View style={[styles.title, bar, { width: `${50 + (i % 2) * 20}%` }]} />
          <View style={[styles.meta, bar]} />
        </View>
      ))}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  row: {
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.three,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: { height: 16, borderRadius: 6 },
  meta: { height: 10, width: '40%', borderRadius: 5, marginTop: 2 },
});
