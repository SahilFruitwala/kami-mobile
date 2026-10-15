import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useState, type ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, { FadeIn, FadeInUp, FadeOut, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { topicIcon } from '@/lib/gloss/format';
import { bookSpineLook, seeded, topicFamily, topicLabel, type TopicId } from '@/lib/gloss/palette';
import { VerticalText } from './shelf';

/** Phone scale for the web's 200–250px spines. */
export const BOOK_SCALE = 0.66;
export const BOOK_ROW_HEIGHT = Math.round(250 * BOOK_SCALE);

type SpineItem = { id: string; title: string; author: string; siteName: string; tags: string[]; readingMinutes: number; archived: boolean; highlights?: unknown[] };

export function bookSpineWidth(item: SpineItem, topic: TopicId) {
  return Math.round(bookSpineLook(item, topic).width * BOOK_SCALE);
}

/** A library article as a cloth-bound spine: topic colour, head and tail bands, title up the spine. */
export function BookSpine({ item, topic }: { item: SpineItem; topic: TopicId }) {
  const look = bookSpineLook(item, topic);
  const width = Math.round(look.width * BOOK_SCALE);
  const height = Math.round(look.height * BOOK_SCALE);
  const fam = topicFamily(topic);
  const titleLen = Math.round(height * (look.label ? 0.58 : 0.66));
  const titleStyle =
    look.titleStyle === 'caps'
      ? { fontFamily: Type.sansSemiBold, fontSize: 7.5, letterSpacing: 1 }
      : look.titleStyle === 'italic'
        ? { fontFamily: Type.displayItalic, fontSize: 10.5 }
        : { fontFamily: Type.display, fontSize: 10 };
  const title = (
    <Text numberOfLines={1} style={[titleStyle, { color: look.label ? fam.dark : look.ink }]}>
      {look.titleStyle === 'caps' ? item.title.toUpperCase() : item.title}
    </Text>
  );
  const last = (item.author || item.siteName || '').split(/\s+/).pop()?.slice(0, 7) ?? '';
  return (
    <View style={[styles.spine, { width, height, backgroundColor: look.color }]}>
      <View style={[styles.band, { top: 7, backgroundColor: look.ink }]} />
      <View style={[styles.band, { top: 10, opacity: 0.18, backgroundColor: look.ink }]} />
      <View style={[styles.band, { bottom: 7, backgroundColor: look.ink }]} />
      <View style={[styles.band, { bottom: 10, opacity: 0.18, backgroundColor: look.ink }]} />
      <View style={styles.shadeL} />
      <View style={styles.shadeR} />
      {look.ribbon ? <Ribbon style={{ right: 4 }} /> : null}
      <View style={styles.spineCol}>
        {look.mark ? <Ionicons name={topicIcon(topic)} size={9} color={look.ink} style={{ opacity: 0.7 }} /> : <View style={{ height: 9 }} />}
        {look.label ? (
          <View style={[styles.spineLabel, { width: width - 6 }]}>
            <VerticalText length={titleLen} thickness={width - 8}>
              {title}
            </VerticalText>
          </View>
        ) : (
          <VerticalText length={titleLen} thickness={width - 2}>
            {title}
          </VerticalText>
        )}
        <Text numberOfLines={1} style={[styles.spineFoot, { color: look.ink }]}>
          {width > 24 ? last.toUpperCase() : ''}
        </Text>
      </View>
    </View>
  );
}

/** Bookmark ribbon: marks pieces you've started (they have highlights). */
export function Ribbon({ style }: { style?: object }) {
  const theme = useTheme();
  return (
    <View style={[styles.ribbon, style]} pointerEvents="none">
      <View style={[styles.ribbonBody, { backgroundColor: theme.accentRed }]} />
      <View style={[styles.ribbonNotch, { borderTopColor: theme.accentRed }]} />
    </View>
  );
}

/* ——— Cover ——— */

type CoverItem = { id: string; title: string; author: string; tags: string[]; heroImage: string | null; published: string | null; savedAt: number };

/** The front of the book: topic cloth, a hairline frame, the photo printed in the topic's ink. */
export function BookCover({ item, topic, width }: { item: CoverItem; topic: TopicId; width: number }) {
  const fam = topicFamily(topic);
  const height = Math.round(width * (620 / 430));
  const year = new Date(item.published ?? item.savedAt).getFullYear();
  const u = width / 100;
  return (
    <View style={[styles.cover, { width, height, backgroundColor: fam.dark }]}>
      <View style={[styles.hinge, { width: 2.8 * u }]} />
      <View style={[styles.frame, { top: 3.7 * u, right: 3.7 * u, bottom: 3.7 * u, left: 6 * u }]} />
      <View style={{ marginTop: 8 * u, marginLeft: 10 * u, marginRight: 8 * u, aspectRatio: 1.05, overflow: 'hidden', borderRadius: 2 }}>
        <CoverArt item={item} topic={topic} />
      </View>
      <Text numberOfLines={1} style={[styles.coverMeta, { marginTop: 6 * u, marginHorizontal: 9 * u, fontSize: Math.max(7, 2.8 * u) }]}>
        {topicLabel(topic, item.tags).toUpperCase()} {Number.isFinite(year) ? year : ''}
      </Text>
      <Text numberOfLines={3} style={[styles.coverTitle, { marginTop: 2.5 * u, marginHorizontal: 9 * u, fontSize: Math.max(11, 7 * u), lineHeight: Math.max(13, 7.9 * u) }]}>
        {item.title}
      </Text>
      {item.author ? (
        <Text numberOfLines={1} style={[styles.coverAuthor, { marginTop: 2 * u, marginHorizontal: 9 * u, fontSize: Math.max(9, 3.9 * u) }]}>
          {item.author}
        </Text>
      ) : null}
    </View>
  );
}

function CoverArt({ item, topic }: { item: CoverItem; topic: TopicId }) {
  const fam = topicFamily(topic);
  const [broken, setBroken] = useState(false);
  if (item.heroImage && !broken) {
    return (
      <View style={[StyleSheet.absoluteFill, { backgroundColor: '#F6F1DE' }]}>
        <Image source={item.heroImage} style={StyleSheet.absoluteFill} contentFit="cover" onError={() => setBroken(true)} transition={150} />
        {/* Print the photo in the topic's ink: keep its light and shade, take the cloth's colour. */}
        <View style={[StyleSheet.absoluteFill, { backgroundColor: fam.dark, mixBlendMode: 'color', opacity: 0.9 }]} />
      </View>
    );
  }
  return <TopicArt topic={topic} seed={item.id} />;
}

/** Engraving-style fallback art: rings around a seeded sun and a medallion with the topic icon. */
export function TopicArt({ topic, seed, iconScale = 1 }: { topic: TopicId; seed: string; iconScale?: number }) {
  const fam = topicFamily(topic);
  const rand = seeded(`${topic}:${seed}`);
  const sunX = 18 + rand() * 64;
  const sunY = 18 + rand() * 20;
  return (
    <View style={[StyleSheet.absoluteFill, styles.art, { backgroundColor: '#F6F1DE' }]}>
      {Array.from({ length: 6 }).map((_, i) => {
        const r = 6 + i * 7;
        return (
          <View
            key={i}
            style={{
              position: 'absolute',
              left: `${sunX}%`,
              top: `${sunY}%`,
              width: r * 2,
              height: r * 2,
              marginLeft: -r,
              marginTop: -r,
              borderRadius: r,
              borderWidth: 0.8,
              borderColor: fam.dark,
              opacity: 0.45 - i * 0.06,
            }}
          />
        );
      })}
      <View style={[styles.hill, { backgroundColor: fam.light, opacity: 0.55, bottom: '-30%', left: '-20%', transform: [{ rotate: '-6deg' }] }]} />
      <View style={[styles.hill, { backgroundColor: fam.mid, opacity: 0.35, bottom: '-45%', right: '-30%', transform: [{ rotate: '8deg' }] }]} />
      <View style={[styles.medallionRing, { borderColor: fam.dark, height: `${46 * iconScale}%` }]}>
        <View style={[styles.medallion, { borderColor: fam.dark }]}>
          <Ionicons name={topicIcon(topic)} size={24 * iconScale} color={fam.dark} />
        </View>
      </View>
    </View>
  );
}

/** Thin ornament between the title and the summary. */
export function Ornament({ color }: { color: string }) {
  return (
    <View style={styles.ornament}>
      <View style={[styles.ornLine, { backgroundColor: color }]} />
      <Ionicons name="sparkles-outline" size={11} color={color} />
      <View style={[styles.ornLine, { backgroundColor: color }]} />
    </View>
  );
}

/**
 * The phone take on the web's pull-out: the page behind fades to paper, the cover rises in, and
 * the details page reveals line by line. "Put it back" (or a tap outside) closes it.
 */
export function PullOutSheet({ visible, onClose, cover, children }: { visible: boolean; onClose: () => void; cover: ReactNode; children: ReactNode[] }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="none" statusBarTranslucent onRequestClose={onClose}>
      {visible ? (
        <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(140)} style={[StyleSheet.absoluteFill, { backgroundColor: theme.background + 'F0' }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel="Put it back" />
          <ScrollView
            contentContainerStyle={[styles.pullScroll, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }]}
            showsVerticalScrollIndicator={false}>
            <Animated.View entering={ZoomIn.springify().damping(16).stiffness(170)} style={styles.pullCover}>
              {cover}
            </Animated.View>
            <View style={[styles.page, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              {children.map((c, n) => (
                <Animated.View key={n} entering={FadeInUp.duration(220).delay(160 + n * 40)}>
                  {c}
                </Animated.View>
              ))}
            </View>
          </ScrollView>
        </Animated.View>
      ) : null}
    </Modal>
  );
}

/** "Read in Kami →" with an in-place loading state (the label swaps, the width stays). */
export function Cta({ label, loadingLabel, loading, onPress }: { label: string; loadingLabel: string; loading: boolean; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ busy: loading }}
      disabled={loading}
      onPress={onPress}
      style={({ pressed }) => [styles.cta, { backgroundColor: theme.accent, opacity: loading ? 0.8 : pressed ? 0.88 : 1 }]}>
      <Text style={[styles.ctaText, { color: theme.onAccent }]}>{loading ? loadingLabel : `${label}  →`}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  spine: {
    overflow: 'hidden',
    borderTopLeftRadius: 2,
    borderTopRightRadius: 2,
    borderBottomLeftRadius: 1,
    borderBottomRightRadius: 1,
  },
  band: { position: 'absolute', left: 0, right: 0, height: 1.5, opacity: 0.35 },
  shadeL: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 2, backgroundColor: 'rgba(255,255,255,0.12)' },
  shadeR: { position: 'absolute', right: 0, top: 0, bottom: 0, width: 2, backgroundColor: 'rgba(0,0,0,0.14)' },
  spineCol: { flex: 1, alignItems: 'center', justifyContent: 'space-between', paddingTop: 15, paddingBottom: 14 },
  spineLabel: { alignItems: 'center', paddingVertical: 4, borderRadius: 1, backgroundColor: '#F6F1DE' },
  spineFoot: { fontFamily: Type.sansSemiBold, fontSize: 5.5, letterSpacing: 0.6, opacity: 0.6 },
  ribbon: { position: 'absolute', top: -1, width: 5, zIndex: 2 },
  ribbonBody: { width: 5, height: 20 },
  ribbonNotch: { width: 0, height: 0, borderLeftWidth: 2.5, borderRightWidth: 2.5, borderTopWidth: 4, borderLeftColor: 'transparent', borderRightColor: 'transparent' },
  cover: { overflow: 'hidden', borderTopLeftRadius: 2, borderBottomLeftRadius: 2, borderTopRightRadius: 4, borderBottomRightRadius: 4 },
  hinge: { position: 'absolute', top: 0, bottom: 0, left: 0, backgroundColor: 'rgba(0,0,0,0.22)' },
  frame: { position: 'absolute', borderWidth: 1, borderColor: 'rgba(246,241,222,0.45)', borderRadius: 2 },
  coverMeta: { fontFamily: Type.sansSemiBold, letterSpacing: 1.1, color: '#F6F1DE', opacity: 0.75 },
  coverTitle: { fontFamily: Type.display, color: '#F6F1DE' },
  coverAuthor: { fontFamily: Type.displayItalic, color: '#F6F1DE', opacity: 0.8 },
  art: { overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  hill: { position: 'absolute', width: '140%', height: '70%', borderRadius: 999 },
  medallionRing: { aspectRatio: 1, borderRadius: 999, borderWidth: 1, padding: 4, backgroundColor: '#F6F1DE' },
  medallion: { flex: 1, borderRadius: 999, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F6F1DE' },
  ornament: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  ornLine: { width: 28, height: StyleSheet.hairlineWidth, opacity: 0.6 },
  pullScroll: { alignItems: 'center', paddingHorizontal: 20, gap: 20, flexGrow: 1, justifyContent: 'center' },
  pullCover: {
    shadowColor: '#211E17',
    shadowOpacity: 0.35,
    shadowRadius: 30,
    shadowOffset: { width: 0, height: 18 },
    elevation: 14,
  },
  page: { alignSelf: 'stretch', maxWidth: 520, width: '100%', borderRadius: 16, borderWidth: 1, padding: 22, gap: 14 },
  cta: { height: 52, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  ctaText: { fontFamily: Type.sansMedium, fontSize: 15 },
});

export function useCoverWidth(max = 220) {
  const { width } = useWindowDimensions();
  return Math.min(max, Math.round(width * 0.5));
}
