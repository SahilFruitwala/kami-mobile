import { Image } from 'expo-image';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { useCharacter } from '@/hooks/use-character';
import { useTheme } from '@/hooks/use-theme';
import { CHARACTERS } from '@/lib/characters';

/** Pick a portrait (web Settings → Account → Character). Saved on the Clerk account. */
export default function AvatarScreen() {
  const theme = useTheme();
  const { displayId, saving, select } = useCharacter();

  return (
    <ScrollView style={{ backgroundColor: theme.background }} contentContainerStyle={styles.page}>
      <ThemedText type="small" themeColor="textSecondary">
        Pick one of these instead of the default silhouette. You can change it anytime.
      </ThemedText>
      <View style={styles.grid} accessibilityRole="radiogroup" accessibilityLabel="Avatar character">
        {CHARACTERS.map((c) => {
          const selected = c.id === displayId;
          return (
            <Pressable
              key={c.id}
              accessibilityRole="radio"
              accessibilityLabel={`${c.label}, ${c.gloss}`}
              accessibilityState={{ checked: selected, selected, disabled: saving }}
              disabled={saving}
              onPress={() => void select(c.id)}
              style={({ pressed }) => [
                styles.option,
                selected && { backgroundColor: theme.backgroundSelected },
                (pressed || (saving && !selected)) && styles.dim,
              ]}>
              <View style={[styles.ring, { borderColor: selected ? theme.text : 'transparent' }]}>
                <Image source={c.image} style={styles.portrait} contentFit="cover" accessible={false} />
              </View>
              <ThemedText type="smallBold">{c.label}</ThemedText>
              <ThemedText type="caption" themeColor="textSecondary" style={styles.gloss}>
                {c.gloss}
              </ThemedText>
            </Pressable>
          );
        })}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: Spacing.three, gap: Spacing.three, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: Spacing.two },
  option: { width: '25%', alignItems: 'center', paddingVertical: Spacing.two, borderRadius: Radius.lg },
  dim: { opacity: 0.6 },
  ring: { padding: 2, borderWidth: 2, borderRadius: Radius.pill, marginBottom: Spacing.one },
  portrait: { width: 60, height: 60, borderRadius: 30 },
  gloss: { textAlign: 'center' },
});
