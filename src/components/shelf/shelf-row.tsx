import { memo, useMemo, useRef, useState, type ReactElement } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, { Easing, FadeIn, SlideInRight, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { ShelfColors, type Family } from '@/constants/shelf';
import { MaxContentWidth } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';
import { SpineFace } from './faces';
import type { Pulled } from './take-down';
import { SHELF_HEIGHT, spineLook, type Volume } from './volume';

export type ShelfGroup = { key: string; label: string; family: Family; volumes: Volume[] };

const slideEase = Easing.bezierFn(0.22, 1, 0.36, 1);

function useShelfColors() {
  const scheme = useColorScheme();
  return ShelfColors[scheme === 'dark' ? 'dark' : 'light'];
}

const Spine = memo(function Spine({
  volume,
  index,
  hidden,
  onPull,
  onPeek,
}: {
  volume: Volume;
  index: number;
  hidden: boolean;
  onPull: (p: Omit<Pulled, 'photo' | 'plate'>) => void;
  onPeek: (v: Volume | null) => void;
}) {
  const look = useMemo(() => spineLook(volume), [volume]);
  const slot = useRef<View>(null);
  const lift = useSharedValue(0);
  const lifted = useAnimatedStyle(() => ({ transform: [{ translateY: -10 * lift.get() }] }));

  const up = () => lift.set(withTiming(1, { duration: 150, easing: slideEase }));
  const down = () => {
    lift.set(withTiming(0, { duration: 200, easing: slideEase }));
    onPeek(null);
  };
  const pull = () => {
    const raised = lift.get() * 10;
    slot.current?.measureInWindow((x, y, width, height) => {
      onPull({ volume, look, from: { x, y: y - raised, width, height } });
      lift.set(0);
    });
  };

  return (
    // The ripple-in when a filter changes: each spine slides in from the right, 15 ms after the last.
    <Animated.View entering={SlideInRight.delay(Math.min(index, 30) * 15).duration(350).easing(slideEase)}>
      <Pressable
        ref={slot}
        accessibilityRole="button"
        accessibilityLabel={volume.title}
        accessibilityHint="Takes it off the shelf"
        onPressIn={up}
        onPressOut={down}
        onPress={pull}
        onLongPress={() => onPeek(volume)}
        delayLongPress={300}
        style={{ opacity: hidden ? 0 : volume.faded ? 0.55 : 1 }}>
        <Animated.View style={[styles.spine, lifted]}>
          <SpineFace volume={volume} look={look} width={look.width} height={look.height} />
          {volume.ribbon ? <View style={[styles.ribbon, { left: look.width * 0.3 }]} /> : null}
        </Animated.View>
      </Pressable>
    </Animated.View>
  );
});

/** Lying-down books at the end of a filtered shelf, purely for the look of it. */
function Stack({ family }: { family: Family }) {
  return (
    <Animated.View entering={FadeIn.delay(450).duration(100)} style={styles.stack}>
      {[
        { w: 92, h: 15, c: family.mid },
        { w: 80, h: 12, c: family.light },
        { w: 98, h: 18, c: family.dark },
      ].map((b, i) => (
        <View key={i} style={{ width: b.w, height: b.h, backgroundColor: b.c, borderRadius: 2, marginLeft: i === 1 ? 8 : 0 }} />
      ))}
    </Animated.View>
  );
}

export function ShelfRow({
  group,
  pulledId,
  onPull,
  stack,
  hint,
}: {
  group: ShelfGroup;
  pulledId: string | null;
  onPull: (p: Omit<Pulled, 'photo' | 'plate'>) => void;
  /** Add the decorative stack (filtered shelves). */
  stack?: boolean;
  hint?: string;
}) {
  const theme = useTheme();
  const c = useShelfColors();
  const [peek, setPeek] = useState<Volume | null>(null);

  return (
    <View style={styles.row}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        <View style={styles.spines}>
          {group.volumes.map((v, i) => (
            <Spine key={v.id} volume={v} index={i} hidden={pulledId === v.id} onPull={onPull} onPeek={setPeek} />
          ))}
          <View style={[styles.bookend, { backgroundColor: c.bookend }]} />
          {stack ? <Stack family={group.family} /> : null}
        </View>
        <View style={[styles.plank, { backgroundColor: c.plank }]}>
          <View style={[styles.plankTop, { backgroundColor: c.plankTop }]} />
        </View>
        {group.label ? (
        <View style={styles.labelRow}>
          <View style={[styles.groupLabel, { borderColor: theme.border }]}>
            <View style={[styles.swatch, { backgroundColor: group.family.mid }]} />
            <Text style={[styles.groupText, { color: theme.text }]}>{group.label}</Text>
            <Text style={[styles.groupCount, { color: theme.textSecondary }]}>{group.volumes.length}</Text>
          </View>
        </View>
        ) : null}
      </ScrollView>
      {peek || hint ? (
        <Text numberOfLines={1} style={[styles.hint, { color: peek ? theme.text : theme.textSecondary }]}>
          {peek ? [peek.title, peek.byline, peek.meta].filter(Boolean).join(' · ') : hint}
        </Text>
      ) : null}
    </View>
  );
}

const SPINE_GAP = 1.5;
const SIDE = 16;
/** Bookend plus breathing room at the end of every row. */
const END = 18 + 4 + 14;

/** Fill each shelf left to right until the next spine would not fit, then start the next one. */
function flow(volumes: Volume[], width: number): ShelfGroup[] {
  const room = width - SIDE * 2 - END;
  const rows: ShelfGroup[] = [];
  let cur: Volume[] = [];
  let used = 0;
  for (const v of volumes) {
    const w = spineLook(v).width + SPINE_GAP;
    if (cur.length && used + w > room) {
      rows.push({ key: `row-${rows.length}`, label: '', family: cur[0].family, volumes: cur });
      cur = [];
      used = 0;
    }
    cur.push(v);
    used += w;
  }
  if (cur.length) rows.push({ key: `row-${rows.length}`, label: '', family: cur[0].family, volumes: cur });
  return rows;
}

/** A wall of shelves. Rows re-mount (and ripple in again) when `animKey` changes. */
export function ShelfWall({
  groups,
  animKey,
  pulledId,
  onPull,
  header,
  empty,
  refreshControl,
  wrap,
}: {
  groups: ShelfGroup[];
  /** Ignore the groups' shelves and flow every volume across as many shelves as the screen needs. */
  wrap?: boolean;
  animKey: string;
  pulledId: string | null;
  onPull: (p: Omit<Pulled, 'photo' | 'plate'>) => void;
  header?: ReactElement | null;
  empty?: ReactElement | null;
  refreshControl?: ReactElement<any>;
}) {
  const { width } = useWindowDimensions();
  // Wrapped: everything stands on one run of shelves; a row is full when the next spine would not fit.
  const rows = useMemo(() => (wrap ? flow(groups.flatMap((g) => g.volumes), Math.min(width, MaxContentWidth)) : groups), [groups, wrap, width]);
  const single = rows.length === 1;
  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      refreshControl={refreshControl}
      contentContainerStyle={rows.length ? styles.wall : styles.grow}>
      {header}
      {rows.length
        ? rows.map((g, i) => (
            <ShelfRow
              key={wrap ? `${animKey}:${i}` : `${animKey}:${g.key}`}
              group={g}
              pulledId={pulledId}
              onPull={onPull}
              stack={single}
              hint={i === 0 ? 'Tap a spine to take it down. Hold to peek.' : undefined}
            />
          ))
        : empty}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  grow: { flexGrow: 1 },
  wall: { paddingBottom: 32, gap: 28 },
  row: { gap: 6 },
  scroll: { flexDirection: 'column', minWidth: '100%' },
  spines: { flexDirection: 'row', alignItems: 'flex-end', gap: 1.5, paddingHorizontal: 16, paddingTop: 16, minHeight: SHELF_HEIGHT },
  spine: { boxShadow: '0 2px 3px rgba(33,30,23,0.18)' },
  ribbon: { position: 'absolute', top: -7, width: 5, height: 16, backgroundColor: '#B8443A', borderTopLeftRadius: 1, borderTopRightRadius: 1 },
  bookend: { width: 18, height: 74, borderTopLeftRadius: 9, borderTopRightRadius: 9, marginLeft: 4 },
  stack: { marginLeft: 18, gap: 0, alignItems: 'flex-start' },
  plank: { height: 14, alignSelf: 'stretch', boxShadow: '0 4px 6px rgba(33,30,23,0.12)' },
  plankTop: { height: 2 },
  labelRow: { flexDirection: 'row', paddingHorizontal: 16, paddingTop: 8 },
  groupLabel: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 24, paddingHorizontal: 8, borderRadius: 6, borderWidth: 1 },
  swatch: { width: 8, height: 8, borderRadius: 2 },
  groupText: { fontSize: 13, fontWeight: '500' },
  groupCount: { fontSize: 13 },
  hint: { fontSize: 13, paddingHorizontal: 16 },
});
