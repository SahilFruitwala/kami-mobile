import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';

import { Fonts } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { ShelfItem } from '@/lib/types';
import { ThemedText } from './themed-text';

/** 2:3 poster / book cover; falls back to the title's first letter on paper. */
export function Cover({ item, width, dimmed }: { item: Pick<ShelfItem, 'title' | 'imageUrl'>; width: number; dimmed?: boolean }) {
  const theme = useTheme();
  const height = width * 1.5;
  return (
    <View style={[styles.frame, { width, height, backgroundColor: theme.backgroundSelected, borderColor: theme.border, opacity: dimmed ? 0.6 : 1 }]}>
      {item.imageUrl ? (
        <Image source={item.imageUrl} style={StyleSheet.absoluteFill} contentFit="cover" accessibilityLabel={`Cover of ${item.title}`} transition={150} />
      ) : (
        <ThemedText style={{ fontFamily: Fonts.serif, fontSize: width * 0.42, lineHeight: width * 0.55, color: theme.textSecondary }}>
          {item.title.charAt(0)}
        </ThemedText>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { borderRadius: 4, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth },
});
