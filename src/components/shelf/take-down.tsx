import { useEffect, useState, type ReactNode } from 'react';
import { Image } from 'expo-image';
import { Modal, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { Motion } from '@/constants/shelf';
import { useTheme } from '@/hooks/use-theme';
import { Bookplate, Cassette, CoverFace, Disc, InsideFace, SpineFace } from './faces';
import { coverAspect, type SpineLook, type Volume } from './volume';

export type Rect = { x: number; y: number; width: number; height: number };

/** A volume taken off the shelf, and where its spine was on screen. */
export type Pulled = {
  volume: Volume;
  look: SpineLook;
  from: Rect;
  /** The image is a real cover (books), not a hero photo to frame. */
  photo?: boolean;
  /** Bookplate details. */
  plate?: { number: number; shelved: string | null };
};

export type PageApi = {
  /** Close the case and slide it back into its gap. */
  putBack: () => void;
  /** Show the loading state on the CTA, dissolve the book, then run `go` (navigate). */
  leave: (go: () => void) => void;
  busy: boolean;
};

/** Staggered rise-in for the open page's contents (chip row, title, author, summary, CTA…). */
export function Rise({ i, children }: { i: number; children: ReactNode }) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.set(withDelay(i * 40, withTiming(1, { duration: 200, easing: Motion.easeOut })));
  }, [i, t]);
  const style = useAnimatedStyle(() => ({ opacity: t.get(), transform: [{ translateY: 6 * (1 - t.get()) }] }));
  return <Animated.View style={style}>{children}</Animated.View>;
}

const LOADING_MS = 450;

/**
 * The signature move: the spine lifts out of its slot, turns to show its cover while flying to the
 * centre, then the front board swings open onto the details page. Everything behind only fades.
 * Putting it back runs the same steps in reverse, faster, and lands with a little wobble.
 */
export function TakeDown({ pulled, onDone, renderPage }: { pulled: Pulled | null; onDone: () => void; renderPage: (api: PageApi) => ReactNode }) {
  if (!pulled) return null;
  return <Stage key={pulled.volume.id} pulled={pulled} onDone={onDone} renderPage={renderPage} />;
}

function Stage({ pulled, onDone, renderPage }: { pulled: Pulled; onDone: () => void; renderPage: (api: PageApi) => ReactNode }) {
  const { volume, look, from } = pulled;
  const theme = useTheme();
  const reduce = useReducedMotion();
  const insets = useSafeAreaInsets();
  const { width: SW, height: SH } = useWindowDimensions();

  // Final cover size: as wide as the phone allows, as tall as fits.
  const aspect = coverAspect(volume.medium);
  let W = Math.min(SW - 48, 360);
  let H = W * aspect;
  const maxH = SH - insets.top - insets.bottom - 56;
  if (H > maxH) {
    H = maxH;
    W = H / aspect;
  }
  const left = (SW - W) / 2;
  const top = insets.top + (SH - insets.top - insets.bottom - H) / 2;

  // The case is hinged at its spine edge. At the start that edge sits on the spine's right side,
  // scaled so the spine face exactly covers the spine on the shelf.
  const s0 = from.height / H;
  const depth = from.width / s0;
  const dx0 = from.x + from.width - left;
  const dy0 = from.y + from.height / 2 - (top + H / 2);

  const lift = useSharedValue(0);
  const turn = useSharedValue(0);
  const fly = useSharedValue(0);
  const swing = useSharedValue(0);
  const dim = useSharedValue(0);
  const solid = useSharedValue(0);
  const wobble = useSharedValue(0);
  const fade = useSharedValue(reduce ? 0 : 1);
  const grow = useSharedValue(1);
  const content = useSharedValue(1);

  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    const ready = () => setOpen(true);
    if (reduce) {
      // Cross-fade at centre instead of travel.
      turn.set(1);
      fly.set(1);
      swing.set(1);
      dim.set(withTiming(1, { duration: 150 }));
      fade.set(withTiming(1, { duration: 150 }, (done) => done && scheduleOnRN(ready)));
      return;
    }
    lift.set(withTiming(1, { duration: 200, easing: Motion.easeOut }));
    turn.set(withDelay(120, withTiming(1, { duration: 400, easing: Motion.easeInOut })));
    fly.set(withDelay(160, withSpring(1, Motion.springBook)));
    dim.set(withTiming(1, { duration: Motion.m, easing: Motion.easeOut }));
    swing.set(withDelay(760, withTiming(1, { duration: Motion.m, easing: Motion.easeInOut }, (done) => done && scheduleOnRN(ready))));
  }, [reduce, lift, turn, fly, swing, dim, fade]);

  const putBack = () => {
    if (closing) return;
    setClosing(true);
    content.set(withTiming(0, { duration: Motion.xs, easing: Motion.easeIn }));
    if (reduce) {
      dim.set(withTiming(0, { duration: 150 }));
      fade.set(withTiming(0, { duration: 150 }, (done) => done && scheduleOnRN(onDone)));
      return;
    }
    swing.set(withDelay(100, withTiming(0, { duration: 150, easing: Motion.easeInOut })));
    fly.set(withDelay(250, withTiming(0, { duration: 350, easing: Motion.easeInOut })));
    dim.set(withDelay(250, withTiming(0, { duration: 350, easing: Motion.easeIn })));
    turn.set(withDelay(550, withTiming(0, { duration: 300, easing: Motion.easeInOut })));
    lift.set(withDelay(820, withTiming(0, { duration: 120, easing: Motion.easeIn })));
    wobble.set(
      withDelay(
        860,
        withSequence(
          withTiming(1.5, { duration: 45 }),
          withTiming(-1.5, { duration: 60 }),
          withTiming(0, { duration: 50 }, (done) => done && scheduleOnRN(onDone)),
        ),
      ),
    );
  };

  const leave = (go: () => void) => {
    if (busy || closing) return;
    setBusy(true);
    const after = () => {
      go();
      // The next screen is now under the paper; lift the paper off it.
      solid.set(withDelay(350, withTiming(0, { duration: 250 })));
      dim.set(withDelay(350, withTiming(0, { duration: 250 }, (done) => done && scheduleOnRN(onDone))));
    };
    setTimeout(() => {
      setClosing(true);
      grow.set(withTiming(1.06, { duration: Motion.m, easing: Motion.easeOut }));
      solid.set(withTiming(1, { duration: Motion.m }));
      fade.set(withTiming(0, { duration: Motion.m, easing: Motion.easeIn }, (done) => done && scheduleOnRN(after)));
    }, LOADING_MS);
  };

  const P = Motion.perspective;
  const caseStyle = useAnimatedStyle(() => {
    const f = fly.get();
    return {
      opacity: fade.get(),
      transform: [
        { translateX: dx0 * (1 - f) },
        { translateY: dy0 * (1 - f) - 40 * lift.get() * (1 - f) },
        { scale: (s0 + (1 - s0) * f) * grow.get() },
        { rotateZ: `${wobble.get()}deg` },
      ],
    };
  });
  const sideStyle = useAnimatedStyle(() => ({ transform: [{ perspective: P }, { rotateY: `${-90 * turn.get()}deg` }] }));
  const frontStyle = useAnimatedStyle(() => ({ transform: [{ perspective: P }, { rotateY: `${90 * (1 - turn.get()) - 180 * swing.get()}deg` }] }));
  const insideStyle = useAnimatedStyle(() => ({ transform: [{ perspective: P }, { rotateY: `${90 * (1 - turn.get()) - 180 * swing.get() + 180}deg` }] }));
  const pageStyle = useAnimatedStyle(() => ({ opacity: swing.get() > 0.02 ? 1 : 0 }));
  const contentStyle = useAnimatedStyle(() => ({ opacity: content.get() }));
  const dimStyle = useAnimatedStyle(() => ({ opacity: dim.get() * (1 - Motion.dimTo) + solid.get() * Motion.dimTo }));

  // Tapes and discs: the poster sleeve is propped up, with the cassette / disc sliding out beside it.
  const artW = W - 40;
  const posterW = artW * 0.42;
  const posterH = posterW * 1.5;
  const sleeve = volume.medium !== 'book' && volume.imageUrl;
  const poster = (
    <View style={[styles.poster, { width: posterW, height: posterH }]}>
      <Image source={volume.imageUrl} style={StyleSheet.absoluteFill} contentFit="cover" accessibilityLabel={`Cover of ${volume.title}`} />
    </View>
  );
  const art = sleeve ? (
    <View style={{ width: artW, height: posterH }}>
      {volume.medium === 'dvd' ? (
        <View style={{ position: 'absolute', right: 0, top: (posterH - artW * 0.62) / 2 }}>
          <Disc volume={volume} size={artW * 0.62} fast={busy} />
        </View>
      ) : (
        <View style={{ position: 'absolute', right: 0, top: (posterH - artW * 0.64 * 0.56) / 2 }}>
          <Cassette volume={volume} width={artW * 0.64} fast={busy} />
        </View>
      )}
      <View style={{ transform: [{ rotate: '-3deg' }] }}>{poster}</View>
    </View>
  ) : volume.medium === 'vhs' ? (
    <Cassette volume={volume} width={W - 48} fast={busy} />
  ) : volume.medium === 'dvd' ? (
    <Disc volume={volume} size={Math.min(W * 0.62, 220)} fast={busy} />
  ) : (
    <Bookplate volume={volume} width={Math.min(W * 0.72, 250)} number={pulled.plate?.number ?? 1} shelved={pulled.plate?.shelved ?? null} />
  );
  const tray = volume.medium === 'vhs' ? styles.vhsTray : volume.medium === 'dvd' ? styles.dvdTray : [styles.bookPage, { borderColor: volume.family.dark }];

  return (
    <Modal visible transparent animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={putBack}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: theme.background }, dimStyle]}>
        <Pressable style={styles.flex} onPress={open ? putBack : undefined} accessibilityRole="button" accessibilityLabel="Put it back" />
      </Animated.View>

      <Animated.View pointerEvents="box-none" style={[styles.case, { left, top, width: W, height: H }, caseStyle]}>
        {/* Right-hand page, revealed as the board swings away. */}
        <Animated.View style={[StyleSheet.absoluteFill, tray, pageStyle]}>
          <ScrollView bounces={false} showsVerticalScrollIndicator={false} contentContainerStyle={styles.pageContent}>
            <View style={styles.art}>{art}</View>
            {open ? (
              <Animated.View style={[volume.medium === 'book' ? undefined : styles.insert, contentStyle]}>{renderPage({ putBack, leave, busy })}</Animated.View>
            ) : null}
          </ScrollView>
        </Animated.View>

        {/* Spine face: what you see on the shelf. */}
        <Animated.View pointerEvents="none" style={[styles.face, { left: -depth, width: depth, height: H, transformOrigin: 'right center' }, sideStyle]}>
          <View style={{ width: look.width, height: look.height, transform: [{ scale: 1 / s0 }], transformOrigin: 'left top' }}>
            <SpineFace volume={volume} look={look} width={look.width} height={look.height} />
          </View>
        </Animated.View>

        {/* Front board, outside: the cover. */}
        <Animated.View pointerEvents="none" style={[styles.face, styles.lifted, { left: 0, width: W, height: H, transformOrigin: 'left center' }, frontStyle]}>
          <CoverFace volume={volume} width={W} height={H} photo={pulled.photo} />
        </Animated.View>

        {/* Front board, inside: endpaper (books) or the inside of the lid (tapes, discs). */}
        <Animated.View pointerEvents="none" style={[styles.face, { left: -W, width: W, height: H, transformOrigin: 'right center' }, insideStyle]}>
          <InsideFace volume={volume} width={W} height={H} />
        </Animated.View>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  case: { position: 'absolute', transformOrigin: 'left center' },
  face: { position: 'absolute', top: 0, backfaceVisibility: 'hidden' },
  lifted: { boxShadow: '0 30px 60px -20px rgba(33,30,23,0.45), 0 12px 24px rgba(33,30,23,0.18)' },
  bookPage: {
    backgroundColor: '#FBFAF6',
    borderWidth: 6,
    borderLeftWidth: 2,
    borderTopRightRadius: 4,
    borderBottomRightRadius: 4,
    overflow: 'hidden',
    boxShadow: '0 30px 60px -20px rgba(33,30,23,0.45), 0 12px 24px rgba(33,30,23,0.18)',
  },
  vhsTray: { backgroundColor: '#151417', borderRadius: 6, overflow: 'hidden', boxShadow: '0 30px 60px -20px rgba(0,0,0,0.5)' },
  dvdTray: { backgroundColor: '#151820', borderRadius: 5, overflow: 'hidden', boxShadow: '0 30px 60px -20px rgba(0,0,0,0.5)' },
  pageContent: { padding: 20, gap: 18, flexGrow: 1 },
  art: { alignItems: 'center', minHeight: 40 },
  poster: { borderRadius: 3, overflow: 'hidden', backgroundColor: '#2A2A30', boxShadow: '0 8px 18px rgba(0,0,0,0.45)' },
  insert: { backgroundColor: '#FBFAF6', borderRadius: 3, padding: 16 },
});
