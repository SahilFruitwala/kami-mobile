import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';

import { Spacing } from '@/constants/theme';

import { ThemedText } from './themed-text';

/** The KAMI mark: 紙 ("paper") on a red seal, the same as the app icon and the web app. */
export function BrandMark({ size = 32, label = true }: { size?: number; label?: boolean }) {
  return (
    <View style={styles.row} accessible accessibilityRole="header" accessibilityLabel="KAMI">
      <Image source={require('../../assets/images/brand.png')} style={{ width: size, height: size }} />
      {label ? <ThemedText type="smallBold" style={styles.word}>KAMI</ThemedText> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  word: { letterSpacing: 1 },
});
