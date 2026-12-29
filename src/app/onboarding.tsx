import Ionicons from '@expo/vector-icons/Ionicons';
import { useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BrandMark } from '@/components/brand';
import { ThemedText } from '@/components/themed-text';
import { Button, type IconName } from '@/components/ui';
import { HighlightColors, Serif, MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { usePrefs } from '@/lib/prefs';

type Page = { key: string; icon?: IconName; title: string; body: string };

const PAGES: Page[] = [
  {
    key: 'read',
    icon: 'book-outline',
    title: 'A calm place to read',
    body: 'Save articles and posts, then read them on warm paper — no ads, no pop-ups, and it all works offline.',
  },
  {
    key: 'save',
    icon: 'share-outline',
    title: 'Save in two taps',
    body: 'Paste a link or share it to KAMI. The full text is kept on your phone and synced to your account.',
  },
  {
    key: 'ink',
    title: 'Highlight what matters',
    body: 'Long-press a word and drag to select. Pick an ink, add a note — every highlight gathers in your Vault.',
  },
  {
    key: 'more',
    icon: 'albums-outline',
    title: 'Shelves and your library, everywhere',
    body: 'Track films, series and books next to what you read — the same KAMI account as on the web.',
  },
];

/** First-run welcome pages. Finishing (or skipping) marks onboarding done; the root layout moves on. */
export default function OnboardingScreen() {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const scroller = useRef<ScrollView>(null);
  const [index, setIndex] = useState(0);
  const [height, setHeight] = useState(0);
  const last = index === PAGES.length - 1;

  const finish = () => usePrefs.getState().setPrefs({ onboarded: true });
  const go = (i: number) => {
    scroller.current?.scrollTo({ x: i * width, animated: true });
    setIndex(i);
  };

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: theme.background }]}>
      <View style={styles.top}>
        <BrandMark size={28} />
        {last ? null : (
          <Pressable accessibilityRole="button" hitSlop={12} onPress={finish}>
            <ThemedText type="smallBold" themeColor="textSecondary">
              Skip
            </ThemedText>
          </Pressable>
        )}
      </View>

      <ScrollView
        ref={scroller}
        horizontal
        pagingEnabled
        bounces={false}
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / width))}
        onLayout={(e) => setHeight(e.nativeEvent.layout.height)}
        style={styles.flex}>
        {PAGES.map((p) => (
          <View key={p.key} style={[styles.page, { width, height: height || undefined }]} accessible accessibilityLabel={`${p.title}. ${p.body}`}>
            <View style={styles.column}>
              <View style={[styles.art, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
                {p.icon ? <Ionicons name={p.icon} size={64} color={theme.accent} /> : <InkSample />}
              </View>
              <ThemedText type="title" style={styles.center}>
                {p.title}
              </ThemedText>
              <ThemedText themeColor="textSecondary" style={styles.center}>
                {p.body}
              </ThemedText>
            </View>
          </View>
        ))}
      </ScrollView>

      <View style={styles.bottom}>
        <View style={styles.dots} accessibilityLabel={`Page ${index + 1} of ${PAGES.length}`}>
          {PAGES.map((p, i) => (
            <Pressable key={p.key} accessibilityRole="button" accessibilityLabel={`Go to page ${i + 1}`} hitSlop={8} onPress={() => go(i)}>
              <View style={[styles.dot, { backgroundColor: i === index ? theme.text : theme.border, width: i === index ? 20 : 8 }]} />
            </Pressable>
          ))}
        </View>
        <Button label={last ? 'Get started' : 'Next'} onPress={last ? finish : () => go(index + 1)} style={styles.cta} />
      </View>
    </SafeAreaView>
  );
}

/** A line of text with the three inks, for the highlight page. */
function InkSample() {
  const theme = useTheme();
  const base = { color: theme.text, fontFamily: Serif.regular, fontSize: 17, lineHeight: 28 };
  return (
    <Text style={[base, styles.sample]}>
      Reading is <Text style={{ backgroundColor: HighlightColors.vermilion }}>a quiet conversation</Text> with someone who{' '}
      <Text style={{ backgroundColor: HighlightColors.bamboo }}>took the time</Text> to think it{' '}
      <Text style={{ backgroundColor: HighlightColors.sumi }}>all the way through.</Text>
    </Text>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  top: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.two,
    minHeight: 44,
  },
  page: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: Spacing.four },
  column: { width: '100%', maxWidth: MaxContentWidth / 1.4, alignItems: 'center', gap: Spacing.three },
  art: {
    width: 220,
    height: 220,
    borderRadius: 110,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.three,
  },
  sample: { paddingHorizontal: Spacing.four, textAlign: 'center' },
  center: { textAlign: 'center' },
  bottom: { paddingHorizontal: Spacing.four, paddingBottom: Spacing.three, gap: Spacing.four, alignItems: 'center' },
  dots: { flexDirection: 'row', gap: Spacing.two, alignItems: 'center' },
  dot: { height: 8, borderRadius: 4 },
  cta: { alignSelf: 'stretch', maxWidth: MaxContentWidth / 1.4, width: '100%' },
});
