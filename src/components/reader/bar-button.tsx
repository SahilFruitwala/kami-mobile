import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet } from 'react-native';

import type { IconName } from '@/components/ui';
import { useTheme } from '@/hooks/use-theme';

type Props = { name: IconName; label: string; onPress: () => void; active?: boolean; disabled?: boolean };

/** An icon button that takes a full 44pt cell, so a row of them never has overlapping targets. */
export function BarButton({ name, label, onPress, active, disabled }: Props) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.button, { opacity: disabled ? 0.3 : pressed ? 0.5 : 1 }]}>
      <Ionicons name={name} size={22} color={active ? theme.accent : theme.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
