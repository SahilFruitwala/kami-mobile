import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, withTiming } from 'react-native-reanimated';

import { Motion } from '@/constants/shelf';
import { useTheme } from '@/hooks/use-theme';
import type { ShelfView } from '@/lib/prefs';

export const VIEW_OPTIONS: Option<ShelfView>[] = [
  { key: 'shelf', label: 'Shelf', icon: 'library-outline' },
  { key: 'list', label: 'List', icon: 'list-outline' },
];

type Option<T extends string> = { key: T; label: string; icon: keyof typeof Ionicons.glyphMap };

/** Pill-track segmented control; the selected pill glides between items. */
export function Segmented<T extends string>({ options, value, onChange }: { options: Option<T>[]; value: T; onChange: (v: T) => void }) {
  const theme = useTheme();
  const [width, setWidth] = useState(0);
  const index = Math.max(0, options.findIndex((o) => o.key === value));
  const item = width ? (width - 6) / options.length : 0;
  const pill = useAnimatedStyle(() => ({ transform: [{ translateX: withTiming(index * item, { duration: Motion.s, easing: Motion.easeOut }) }] }), [index, item]);

  return (
    <View
      accessibilityRole="tablist"
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={[styles.track, { backgroundColor: theme.backgroundSelected }]}>
      {item ? <Animated.View style={[styles.pill, { width: item, backgroundColor: theme.background }, pill]} /> : null}
      {options.map((o) => {
        const on = o.key === value;
        return (
          <Pressable key={o.key} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => onChange(o.key)} style={styles.item}>
            <Ionicons name={o.icon} size={15} color={on ? theme.text : theme.textSecondary} />
            <Text style={[styles.label, { color: on ? theme.text : theme.textSecondary }]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: { flexDirection: 'row', borderRadius: 999, padding: 3, height: 38 },
  pill: { position: 'absolute', top: 3, bottom: 3, left: 3, borderRadius: 999, boxShadow: '0 1px 2px rgba(33,30,23,0.08)' },
  item: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 14 },
  label: { fontSize: 14, fontWeight: '500' },
});
