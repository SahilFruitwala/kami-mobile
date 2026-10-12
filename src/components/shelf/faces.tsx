import { Image } from 'expo-image';
import { useEffect, type ReactNode } from 'react';
import { StyleSheet, Text, View, type ViewStyle } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

import { Fonts } from '@/constants/theme';
import { ShelfColors, hash } from '@/constants/shelf';
import type { SpineLook, Volume } from './volume';

const CREAM = ShelfColors.light.cream;
const INK = ShelfColors.light.ink;
const PLASTIC = '#151417';

/** Children laid out along the spine, reading bottom-to-top like a real book spine. */
function Vertical({ w, h, children, style }: { w: number; h: number; children: ReactNode; style?: ViewStyle }) {
  return (
    <View
      pointerEvents="none"
      style={[{ position: 'absolute', width: h, height: w, left: (w - h) / 2, top: (h - w) / 2, transform: [{ rotate: '-90deg' }], justifyContent: 'center', alignItems: 'center', paddingHorizontal: 10 }, style]}>
      {children}
    </View>
  );
}

const titleFont = (style: SpineLook['titleStyle'], size: number) =>
  style === 'caps'
    ? { fontSize: size * 0.82, letterSpacing: 1.4, fontWeight: '700' as const, textTransform: 'uppercase' as const }
    : { fontSize: size, fontFamily: Fonts.serif, fontStyle: style === 'italic' ? ('italic' as const) : ('normal' as const), fontWeight: '500' as const };

/* ---------- Spines ---------- */

export function SpineFace({ volume, look, width, height }: { volume: Volume; look: SpineLook; width: number; height: number }) {
  if (volume.medium === 'vhs') return <VhsSpine volume={volume} look={look} width={width} height={height} />;
  if (volume.medium === 'dvd') return <DvdSpine volume={volume} look={look} width={width} height={height} />;
  return <BookSpine volume={volume} look={look} width={width} height={height} />;
}

function BookSpine({ volume, look, width: w, height: h }: { volume: Volume; look: SpineLook; width: number; height: number }) {
  const size = Math.max(10, Math.min(14, w * 0.4));
  const ink = look.label || look.color === volume.family.light ? INK : CREAM;
  return (
    <View style={[s.bookSpine, { width: w, height: h, backgroundColor: look.color }]}>
      {/* Roundness: lit left edge, shaded right edge. */}
      <View style={[s.edge, { left: 0, backgroundColor: 'rgba(255,255,255,0.14)' }]} />
      <View style={[s.edge, { right: 0, backgroundColor: 'rgba(0,0,0,0.18)' }]} />
      {look.bands ? (
        <>
          <View style={[s.band, { top: 9 }]} />
          <View style={[s.band, { top: 13 }]} />
          <View style={[s.band, { bottom: 13 }]} />
          <View style={[s.band, { bottom: 9 }]} />
        </>
      ) : null}
      {/* With a label panel, the title stays on the panel. */}
      <View style={look.label ? [s.labelPanel, { top: h * 0.2, bottom: h * 0.2 }] : StyleSheet.absoluteFill}>
        <Vertical w={look.label ? w - 6 : w} h={look.label ? h * 0.6 : h}>
          <Text numberOfLines={1} style={[titleFont(look.titleStyle, size), { color: ink }]}>
            {volume.title}
          </Text>
        </Vertical>
      </View>
      {volume.finished ? <View style={[s.dot, { backgroundColor: '#D9B55A', bottom: 20 }]} /> : null}
    </View>
  );
}

function VhsSpine({ volume, look, width: w, height: h }: { volume: Volume; look: SpineLook; width: number; height: number }) {
  const strip = volume.imageUrl ? h * 0.3 : 0;
  return (
    <View style={[s.vhsSpine, { width: w, height: h }]}>
      <View style={[s.vhsSleeve, { backgroundColor: look.color }]}>
        {volume.imageUrl ? <Image source={volume.imageUrl} style={{ height: strip, width: '100%' }} contentFit="cover" /> : null}
        <View style={s.vhsTitleArea}>
          <Vertical w={w - 6} h={h - 12 - strip - 20}>
            <Text numberOfLines={1} style={s.vhsTitle}>
              {volume.title}
            </Text>
          </Vertical>
        </View>
        <View style={s.vhsBadge}>
          <Text style={s.vhsBadgeText}>VHS</Text>
        </View>
      </View>
      {look.label ? (
        // A rental store sticker.
        <View style={[s.rental, { top: strip + 10 }]}>
          <Text style={s.rentalText}>{String(hash(volume.id) % 100).padStart(2, '0')}</Text>
        </View>
      ) : null}
      {volume.finished ? <View style={[s.dot, { backgroundColor: '#F2C230', bottom: 30 }]} /> : null}
    </View>
  );
}

function DvdSpine({ volume, look, width: w, height: h }: { volume: Volume; look: SpineLook; width: number; height: number }) {
  const size = Math.max(8, Math.min(12, w * 0.42));
  return (
    <View style={[s.dvdSpine, { width: w, height: h }]}>
      <View style={[s.dvdInsert, { backgroundColor: look.color }]}>
        <Text style={[s.dvdLogo, { fontSize: Math.min(8, w * 0.32), color: look.color === volume.family.light ? INK : '#FFFFFF' }]}>DVD</Text>
        {look.bands ? <View style={s.dvdStripe} /> : null}
        <View style={s.flex}>
          <Vertical w={w - 4} h={h - 4 - 34}>
            <Text numberOfLines={1} style={[titleFont(look.titleStyle, size), { color: look.color === volume.family.light ? INK : '#FFFFFF' }]}>
              {volume.title}
            </Text>
          </Vertical>
        </View>
      </View>
      {volume.finished ? <View style={[s.dot, { backgroundColor: '#D9B55A', bottom: 10, width: 6, height: 6 }]} /> : null}
    </View>
  );
}

/* ---------- Covers ---------- */

export function CoverFace({ volume, width: w, height: h, photo }: { volume: Volume; width: number; height: number; photo?: boolean }) {
  if (volume.medium === 'vhs') return <VhsCover volume={volume} width={w} height={h} />;
  if (volume.medium === 'dvd') return <DvdCover volume={volume} width={w} height={h} />;
  return <BookCover volume={volume} width={w} height={h} photo={photo} />;
}

function BookCover({ volume, width: w, height: h, photo }: { volume: Volume; width: number; height: number; photo?: boolean }) {
  const f = volume.family;
  if (photo && volume.imageUrl) {
    return (
      <View style={[s.cover, { width: w, height: h, backgroundColor: f.dark }]}>
        <Image source={volume.imageUrl} style={StyleSheet.absoluteFill} contentFit="cover" />
        <View style={[s.coverSpineStrip, { backgroundColor: 'rgba(0,0,0,0.22)' }]} />
        <View style={s.coverHinge} />
        <Sheen />
      </View>
    );
  }
  const pad = Math.round(w * 0.1);
  return (
    <View style={[s.cover, { width: w, height: h, backgroundColor: f.dark }]}>
      <View style={[s.coverSpineStrip, { backgroundColor: 'rgba(0,0,0,0.2)' }]} />
      <View style={[s.inset, { top: pad * 0.6, bottom: pad * 0.6, left: pad * 0.6 + 12, right: pad * 0.6 }]} />
      <View style={[s.coverBody, { padding: pad, paddingLeft: pad + 12 }]}>
        <View style={[s.artPanel, { height: h * 0.4 }]}>
          {volume.imageUrl ? (
            <>
              <Image source={volume.imageUrl} style={StyleSheet.absoluteFill} contentFit="cover" />
              {/* Two-tone "engraving" feel: wash the photo in the topic colour. */}
              <View style={[StyleSheet.absoluteFill, { backgroundColor: f.dark, opacity: 0.28 }]} />
            </>
          ) : (
            <Text style={[s.initial, { color: f.dark, fontSize: w * 0.3 }]}>{volume.title.charAt(0).toUpperCase()}</Text>
          )}
        </View>
        {volume.meta ? <Text style={[s.meta, { color: f.light }]}>{volume.meta}</Text> : null}
        <Text numberOfLines={3} style={[s.coverTitle, { fontSize: Math.max(18, w * 0.075), lineHeight: Math.max(21, w * 0.087) }]}>
          {volume.title}
        </Text>
        {volume.byline ? (
          <Text numberOfLines={1} style={[s.byline, { color: f.light }]}>
            {volume.byline}
          </Text>
        ) : null}
      </View>
      <View style={s.coverHinge} />
    </View>
  );
}

function VhsCover({ volume, width: w, height: h }: { volume: Volume; width: number; height: number }) {
  return (
    <View style={[s.vhsCase, { width: w, height: h }]}>
      <View style={[s.vhsCoverSleeve, { backgroundColor: volume.family.dark }]}>
        <View style={s.vhsTopBar}>
          <Text style={s.vhsTopLogo}>VHS</Text>
          <View style={s.rainbow}>
            {['#E3483B', '#F08A32', '#F2C230', '#5BB25F', '#3D8BD9'].map((c) => (
              <View key={c} style={[s.rainbowLine, { backgroundColor: c }]} />
            ))}
          </View>
        </View>
        <View style={s.flex}>
          {volume.imageUrl ? (
            <Image source={volume.imageUrl} style={StyleSheet.absoluteFill} contentFit="cover" />
          ) : (
            <View style={s.posterFallback}>
              <Text style={[s.posterFallbackText, { fontSize: w * 0.12 }]} numberOfLines={4}>
                {volume.title}
              </Text>
            </View>
          )}
        </View>
        <View style={s.vhsBottomBar}>
          <Text numberOfLines={2} style={s.vhsCoverTitle}>
            {volume.title}
          </Text>
          <Text style={s.vhsFine}>{volume.meta ? `${volume.meta} · ` : ''}HI-FI STEREO</Text>
        </View>
      </View>
      {volume.finished ? (
        <View style={s.rewind}>
          <Text style={s.rewindText}>BE KIND</Text>
          <Text style={s.rewindBig}>REWIND</Text>
        </View>
      ) : null}
      <Sheen />
    </View>
  );
}

function DvdCover({ volume, width: w, height: h }: { volume: Volume; width: number; height: number }) {
  return (
    <View style={[s.dvdCase, { width: w, height: h }]}>
      <View style={s.dvdHeader}>
        <Text style={s.dvdHeaderText}>DVD</Text>
        <Text style={s.dvdHeaderSub}>VIDEO</Text>
      </View>
      <View style={[s.dvdCoverInsert, { backgroundColor: volume.family.dark }]}>
        {volume.imageUrl ? (
          <Image source={volume.imageUrl} style={StyleSheet.absoluteFill} contentFit="cover" />
        ) : (
          <View style={s.posterFallback}>
            <Text style={[s.posterFallbackText, { fontSize: w * 0.11 }]} numberOfLines={4}>
              {volume.title}
            </Text>
          </View>
        )}
        {volume.meta ? (
          <View style={s.dvdMetaBand}>
            <Text style={s.vhsFine}>{volume.meta}</Text>
          </View>
        ) : null}
      </View>
      {volume.finished ? (
        <View style={s.foil}>
          <Text style={s.foilText}>★</Text>
        </View>
      ) : null}
      <Sheen />
    </View>
  );
}

/** Glossy plastic / laminate reflection. */
function Sheen() {
  return <View pointerEvents="none" style={s.sheen} />;
}

/* ---------- Inside of the front board ---------- */

const DOTS = '•  '.repeat(40);

export function InsideFace({ volume, width: w, height: h }: { volume: Volume; width: number; height: number }) {
  if (volume.medium !== 'book') {
    // Inside of a plastic case lid: molded ribs and the sleeve showing through.
    const bg = volume.medium === 'vhs' ? PLASTIC : '#151820';
    return (
      <View style={[s.lidInside, { width: w, height: h, backgroundColor: bg }]}>
        {Array.from({ length: 6 }, (_, i) => (
          <View key={i} style={[s.rib, { top: (h / 7) * (i + 1) }]} />
        ))}
      </View>
    );
  }
  const f = volume.family;
  return (
    <View style={[s.endpaper, { width: w, height: h, backgroundColor: f.tint, borderColor: f.dark }]}>
      {Array.from({ length: Math.ceil(h / 14) }, (_, i) => (
        <Text key={i} numberOfLines={1} style={[s.dots, { color: f.light, marginLeft: i % 2 ? 7 : 0 }]}>
          {DOTS}
        </Text>
      ))}
    </View>
  );
}

/* ---------- Things inside the case ---------- */

export function Bookplate({ volume, width, number, shelved }: { volume: Volume; width: number; number: number; shelved: string | null }) {
  return (
    <View style={[s.bookplate, { width }]}>
      <Text style={s.exLibris}>EX LIBRIS</Text>
      <Text style={[s.ornament, { color: volume.family.dark }]}>❦</Text>
      <Text style={s.plateReader}>A KAMI reader</Text>
      <Text style={s.plateNo}>
        No. {number}
        {shelved ? ` · shelved ${shelved}` : ''}
      </Text>
    </View>
  );
}

/** Spinning forever at `period` ms per turn (or still, with reduce motion). */
function useSpin(period: number) {
  const reduce = useReducedMotion();
  const turn = useSharedValue(0);
  useEffect(() => {
    if (reduce) return;
    cancelAnimation(turn);
    turn.set(turn.get() % 360);
    turn.set(withRepeat(withTiming(turn.get() + 360, { duration: period, easing: Easing.linear }), -1, false));
    return () => cancelAnimation(turn);
  }, [period, reduce, turn]);
  return useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.get()}deg` }] }));
}

function Reel({ size, period, wound }: { size: number; period: number; wound: number }) {
  const spin = useSpin(period);
  const tape = size * (0.55 + wound * 0.45);
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ position: 'absolute', width: tape, height: tape, borderRadius: tape / 2, backgroundColor: '#3A2A20' }} />
      <Animated.View style={[{ width: size * 0.5, height: size * 0.5, borderRadius: size * 0.25, backgroundColor: '#EDEAE3', alignItems: 'center', justifyContent: 'center' }, spin]}>
        {[0, 60, 120].map((r) => (
          <View key={r} style={{ position: 'absolute', width: size * 0.42, height: 3, backgroundColor: '#1C1B1F', transform: [{ rotate: `${r}deg` }] }} />
        ))}
        <View style={{ width: size * 0.16, height: size * 0.16, borderRadius: size, backgroundColor: '#1C1B1F' }} />
      </Animated.View>
    </View>
  );
}

/** A VHS cassette with a handwritten label; the reels turn, faster while it "rewinds". */
export function Cassette({ volume, width, fast }: { volume: Volume; width: number; fast?: boolean }) {
  const h = width * 0.56;
  const reel = h * 0.42;
  const period = fast ? 700 : 4200;
  return (
    <View style={[s.cassette, { width, height: h }]}>
      <View style={s.cassetteLabel}>
        <View style={[s.labelLine, { backgroundColor: '#D9534A' }]} />
        <Text numberOfLines={1} style={s.handwriting}>
          {volume.title}
        </Text>
        <View style={[s.labelLine, { backgroundColor: '#4F7BC2' }]} />
      </View>
      <View style={[s.window, { height: reel + 12 }]}>
        <Reel size={reel} period={period} wound={0.85} />
        <View style={s.tapeBridge} />
        <Reel size={reel} period={period} wound={0.25} />
      </View>
      <View style={s.screws}>
        <View style={s.screw} />
        <View style={s.screw} />
      </View>
    </View>
  );
}

/** A picture disc: poster printed on the label side, silver rim, spinning slowly. */
export function Disc({ volume, size, fast }: { volume: Volume; size: number; fast?: boolean }) {
  const spin = useSpin(fast ? 600 : 9000);
  return (
    <View style={{ width: size, height: size }}>
      <Animated.View style={[s.disc, { width: size, height: size, borderRadius: size / 2, backgroundColor: volume.family.mid }, spin]}>
        {volume.imageUrl ? <Image source={volume.imageUrl} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
        {/* Iridescent rings, the silver data area at the rim. */}
        <View style={[s.ring, { borderRadius: size / 2, borderWidth: size * 0.05, borderColor: 'rgba(220,224,232,0.9)' }]} />
        <View style={[s.ring, { margin: size * 0.05, borderRadius: size, borderWidth: 1.5, borderColor: 'rgba(170,140,230,0.55)' }]} />
        <View style={[s.ring, { margin: size * 0.065, borderRadius: size, borderWidth: 1, borderColor: 'rgba(120,210,220,0.5)' }]} />
        <Text numberOfLines={1} style={[s.discTitle, { top: size * 0.68, width: size * 0.6, left: size * 0.2 }]}>
          {volume.title}
        </Text>
      </Animated.View>
      {/* Hub and hole stay put; the light catches the same spot as it spins. */}
      <View style={[s.hub, { width: size * 0.3, height: size * 0.3, borderRadius: size, left: size * 0.35, top: size * 0.35 }]}>
        <View style={{ width: size * 0.11, height: size * 0.11, borderRadius: size, backgroundColor: '#151820' }} />
      </View>
      <View pointerEvents="none" style={[s.ring, { borderRadius: size, borderWidth: size * 0.12, borderTopColor: 'rgba(255,255,255,0.22)', borderLeftColor: 'rgba(255,255,255,0.08)', borderRightColor: 'transparent', borderBottomColor: 'transparent' }]} />
    </View>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1 },
  bookSpine: { borderTopLeftRadius: 3, borderTopRightRadius: 3, borderBottomLeftRadius: 1, borderBottomRightRadius: 1, overflow: 'hidden' },
  edge: { position: 'absolute', top: 0, bottom: 0, width: 2 },
  band: { position: 'absolute', left: 0, right: 0, height: 1.5, backgroundColor: 'rgba(255,255,255,0.32)' },
  labelPanel: { position: 'absolute', left: 3, right: 3, backgroundColor: CREAM, borderRadius: 1 },
  dot: { position: 'absolute', alignSelf: 'center', width: 7, height: 7, borderRadius: 4 },

  vhsSpine: { backgroundColor: PLASTIC, borderRadius: 3, paddingVertical: 6, paddingHorizontal: 3 },
  vhsSleeve: { flex: 1, overflow: 'hidden', borderRadius: 1 },
  vhsTitleArea: { flex: 1 },
  vhsTitle: { color: '#FFFFFF', fontSize: 12, fontWeight: '800', letterSpacing: 1.2, textTransform: 'uppercase' },
  vhsBadge: { height: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF', margin: 3, borderRadius: 1 },
  vhsBadgeText: { fontSize: 8, fontWeight: '900', fontStyle: 'italic', color: '#111', letterSpacing: 0.5 },
  rental: { position: 'absolute', right: -2, backgroundColor: '#F4F0E4', borderRadius: 2, paddingHorizontal: 3, paddingVertical: 1, transform: [{ rotate: '4deg' }] },
  rentalText: { fontSize: 8, fontWeight: '700', color: '#B8443A' },

  dvdSpine: { backgroundColor: '#11131A', borderRadius: 2, padding: 2 },
  dvdInsert: { flex: 1, borderRadius: 1, overflow: 'hidden', alignItems: 'center' },
  dvdLogo: { color: '#FFFFFF', fontWeight: '900', fontStyle: 'italic', marginTop: 5, height: 12 },
  dvdStripe: { height: 2, alignSelf: 'stretch', backgroundColor: 'rgba(255,255,255,0.55)', marginTop: 4, marginBottom: 10 },

  cover: { borderTopRightRadius: 4, borderBottomRightRadius: 4, borderTopLeftRadius: 2, borderBottomLeftRadius: 2, overflow: 'hidden' },
  coverSpineStrip: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 12 },
  coverHinge: { position: 'absolute', left: 12, top: 0, bottom: 0, width: 1, backgroundColor: 'rgba(255,255,255,0.12)' },
  inset: { position: 'absolute', borderWidth: 1, borderColor: 'rgba(246,241,222,0.4)', borderRadius: 1 },
  coverBody: { flex: 1, gap: 8 },
  artPanel: { backgroundColor: CREAM, borderRadius: 2, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  initial: { fontFamily: Fonts.serif, fontStyle: 'italic' },
  meta: { fontSize: 11, fontWeight: '700', letterSpacing: 1.6, textTransform: 'uppercase' },
  coverTitle: { color: CREAM, fontFamily: Fonts.serif },
  byline: { fontFamily: Fonts.serif, fontStyle: 'italic', fontSize: 15 },

  vhsCase: { backgroundColor: PLASTIC, borderRadius: 6, padding: 7, overflow: 'hidden' },
  vhsCoverSleeve: { flex: 1, borderRadius: 2, overflow: 'hidden' },
  vhsTopBar: { height: 34, backgroundColor: '#0D0D0F', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, gap: 10 },
  vhsTopLogo: { color: '#FFFFFF', fontSize: 18, fontWeight: '900', fontStyle: 'italic', letterSpacing: 1 },
  rainbow: { flex: 1, gap: 2 },
  rainbowLine: { height: 2 },
  vhsBottomBar: { backgroundColor: '#0D0D0F', paddingHorizontal: 10, paddingVertical: 8, gap: 2 },
  vhsCoverTitle: { color: '#FFFFFF', fontSize: 17, fontWeight: '900', letterSpacing: 1, textTransform: 'uppercase' },
  vhsFine: { color: 'rgba(255,255,255,0.7)', fontSize: 9, fontWeight: '700', letterSpacing: 1.4, textTransform: 'uppercase' },
  posterFallback: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 16 },
  posterFallbackText: { color: CREAM, fontWeight: '900', textAlign: 'center', textTransform: 'uppercase', letterSpacing: 1 },
  rewind: {
    position: 'absolute',
    top: 48,
    right: 14,
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: '#F2C230',
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ rotate: '12deg' }],
    boxShadow: '0 2px 4px rgba(0,0,0,0.35)',
  },
  rewindText: { fontSize: 9, fontWeight: '800', color: '#B8443A', letterSpacing: 0.5 },
  rewindBig: { fontSize: 13, fontWeight: '900', color: '#B8443A' },

  dvdCase: { backgroundColor: '#151820', borderRadius: 5, padding: 6, paddingTop: 0, overflow: 'hidden' },
  dvdHeader: { height: 26, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 },
  dvdHeaderText: { color: '#FFFFFF', fontWeight: '900', fontStyle: 'italic', fontSize: 14 },
  dvdHeaderSub: { color: 'rgba(255,255,255,0.75)', fontWeight: '700', fontSize: 9, letterSpacing: 2 },
  dvdCoverInsert: { flex: 1, borderRadius: 2, overflow: 'hidden' },
  dvdMetaBand: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.55)', paddingVertical: 5, paddingHorizontal: 8 },
  foil: { position: 'absolute', top: 36, right: 14, width: 34, height: 34, borderRadius: 17, backgroundColor: '#D9B55A', alignItems: 'center', justifyContent: 'center', boxShadow: '0 1px 3px rgba(0,0,0,0.4)' },
  foilText: { color: '#5A4310', fontSize: 16 },

  sheen: {
    position: 'absolute',
    top: -40,
    bottom: -40,
    left: '18%',
    width: '22%',
    backgroundColor: 'rgba(255,255,255,0.09)',
    transform: [{ rotate: '18deg' }],
  },

  lidInside: { borderRadius: 6, overflow: 'hidden' },
  rib: { position: 'absolute', left: 10, right: 10, height: 1, backgroundColor: 'rgba(255,255,255,0.06)' },
  endpaper: { borderWidth: 6, borderRightWidth: 0, overflow: 'hidden', paddingTop: 6, paddingLeft: 6, borderTopLeftRadius: 4, borderBottomLeftRadius: 4 },
  dots: { fontSize: 5, lineHeight: 14, letterSpacing: 2 },

  bookplate: {
    alignSelf: 'center',
    backgroundColor: CREAM,
    borderRadius: 2,
    paddingVertical: 14,
    paddingHorizontal: 16,
    alignItems: 'center',
    gap: 2,
    transform: [{ rotate: '-1.5deg' }],
    boxShadow: '0 2px 6px rgba(33,30,23,0.15)',
    borderWidth: 1,
    borderColor: 'rgba(33,30,23,0.08)',
  },
  exLibris: { fontSize: 11, fontWeight: '700', letterSpacing: 3, color: INK },
  ornament: { fontSize: 20, lineHeight: 24 },
  plateReader: { fontFamily: Fonts.serif, fontStyle: 'italic', fontSize: 15, color: INK },
  plateNo: { fontSize: 11, color: '#8A857A' },

  cassette: { alignSelf: 'center', backgroundColor: '#1C1B1F', borderRadius: 8, padding: 10, gap: 8, boxShadow: '0 6px 14px rgba(0,0,0,0.35)' },
  cassetteLabel: { backgroundColor: '#F4F0E4', borderRadius: 3, paddingHorizontal: 10, paddingVertical: 5, gap: 3 },
  labelLine: { height: 1.5 },
  handwriting: { fontFamily: Fonts.serif, fontStyle: 'italic', fontSize: 16, color: '#2B2F7A' },
  window: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: 'rgba(80,80,90,0.45)', borderRadius: 6, paddingHorizontal: 10, marginHorizontal: 14 },
  tapeBridge: { flex: 1, height: 2, backgroundColor: '#3A2A20', marginHorizontal: -4, alignSelf: 'flex-end', marginBottom: 6 },
  screws: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 2 },
  screw: { width: 5, height: 5, borderRadius: 3, backgroundColor: '#3A393F' },

  disc: { overflow: 'hidden', boxShadow: '0 4px 10px rgba(0,0,0,0.4)' },
  ring: { ...StyleSheet.absoluteFill },
  discTitle: { position: 'absolute', textAlign: 'center', color: '#FFFFFF', fontSize: 11, fontWeight: '800', letterSpacing: 1, textTransform: 'uppercase', textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 3 },
  hub: { position: 'absolute', backgroundColor: 'rgba(225,229,236,0.92)', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(0,0,0,0.12)' },
});
