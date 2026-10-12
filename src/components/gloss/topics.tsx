import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInUp } from 'react-native-reanimated';

import { Spacing, Type } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';
import { minutesLabel, topicIcon } from '@/lib/gloss/format';
import { bookSpineLook, topicBlurb, topicFamily, topicLabel, type TopicId } from '@/lib/gloss/palette';
import type { ItemSummary } from '@/lib/db/items';
import { TopicArt } from './book';

export type TopicBucket = { topic: TopicId; items: ItemSummary[] };

const totalMinutes = (items: ItemSummary[]) => items.reduce((n, it) => n + (it.readingMinutes || 0), 0);

/** A tag as a tinted card: art strip, name in the tag's ink, and a mini shelf of its spines. */
export function TopicCard({ bucket, index, onOpen }: { bucket: TopicBucket; index: number; onOpen: () => void }) {
  const fam = topicFamily(bucket.topic);
  const name = topicLabel(bucket.topic, bucket.items[0]?.tags);
  const bars = bucket.items.slice(0, 30);
  return (
    <Animated.View entering={FadeInUp.duration(250).delay(Math.min(index, 12) * 30)}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${name}, ${bucket.items.length} pieces`}
        onPress={onOpen}
        style={({ pressed }) => [styles.card, { backgroundColor: fam.tint, transform: [{ scale: pressed ? 0.98 : 1 }] }]}>
        <View style={styles.cardArt}>
          <TopicArt topic={bucket.topic} seed="card" iconScale={0.8} />
        </View>
        <View style={styles.cardBody}>
          <View style={styles.cardTitle}>
            <Ionicons name={topicIcon(bucket.topic)} size={18} color={fam.dark} />
            <Text numberOfLines={1} style={[styles.cardName, { color: fam.dark }]}>
              {name}
            </Text>
          </View>
          <Text style={[styles.cardMeta, { color: fam.dark }]}>
            {bucket.items.length} piece{bucket.items.length === 1 ? '' : 's'} · {minutesLabel(totalMinutes(bucket.items))}
          </Text>
          <View style={[styles.bars, { borderBottomColor: fam.light }]}>
            {bars.map((it) => {
              const look = bookSpineLook(it, bucket.topic);
              return (
                <View
                  key={it.id}
                  style={{ width: Math.max(3, look.width / 6), height: `${Math.round((look.height / 250) * 100)}%`, backgroundColor: look.color, borderTopLeftRadius: 1, borderTopRightRadius: 1 }}
                />
              );
            })}
          </View>
        </View>
      </Pressable>
    </Animated.View>
  );
}

/** Header of a single tag's page: back link, the big name in its ink, blurb and totals. */
export function TopicHeader({ topic, items, onBack }: { topic: TopicId; items: ItemSummary[]; onBack: () => void }) {
  const theme = useTheme();
  // The family's dark ink disappears on the night paper; use its light shade there.
  const ink = useColorScheme() === 'dark' ? topicFamily(topic).light : topicFamily(topic).dark;
  return (
    <View style={styles.topicHeader}>
      <Pressable accessibilityRole="button" onPress={onBack} hitSlop={8} style={styles.back}>
        <Ionicons name="arrow-back" size={16} color={theme.textSecondary} />
        <Text style={[styles.backText, { color: theme.textSecondary }]}>All tags</Text>
      </Pressable>
      <View style={styles.topicTitleRow}>
        <Ionicons name={topicIcon(topic)} size={30} color={ink} />
        <Text style={[styles.topicTitle, { color: ink }]} numberOfLines={2}>
          {topicLabel(topic, items[0]?.tags)}
        </Text>
      </View>
      <Text style={[styles.blurb, { color: theme.textSoft }]}>{topicBlurb(topic)}</Text>
      <Text style={[styles.topicStats, { color: theme.textSecondary }]}>
        <Text style={{ color: theme.text, fontFamily: Type.sansMedium }}>{items.length}</Text> piece{items.length === 1 ? '' : 's'} ·{' '}
        <Text style={{ color: theme.text, fontFamily: Type.sansMedium }}>{minutesLabel(totalMinutes(items))}</Text> of reading
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 16, overflow: 'hidden' },
  cardArt: { height: 110 },
  cardBody: { padding: 16, paddingTop: 14 },
  cardTitle: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardName: { flex: 1, fontFamily: Type.display, fontSize: 24, lineHeight: 28 },
  cardMeta: { marginTop: 2, fontFamily: Type.sans, fontSize: 13, opacity: 0.7 },
  bars: { marginTop: 14, height: 40, flexDirection: 'row', alignItems: 'flex-end', gap: 2, borderBottomWidth: 2, overflow: 'hidden' },
  topicHeader: { paddingTop: Spacing.three, paddingBottom: 18 },
  back: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', marginBottom: 14 },
  backText: { fontFamily: Type.sans, fontSize: 14 },
  topicTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  topicTitle: { flex: 1, fontFamily: Type.display, fontSize: 42, lineHeight: 46, letterSpacing: -0.8 },
  blurb: { marginTop: 10, fontFamily: Type.display, fontSize: 18, lineHeight: 24 },
  topicStats: { marginTop: 8, fontFamily: Type.sans, fontSize: 14 },
});
