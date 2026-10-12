import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { FadeInRight, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';

import type { IconName } from '@/components/ui';
import { Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/**
 * The Gloss shelf on a phone: spines stand on wooden planks and wrap onto the next plank when a row
 * is full, one continuous shelf with a divider card before each group (web `gloss/shelf.tsx`).
 * Rows are packed in JS so the screen can hand them to a FlatList and only draw what is visible.
 */

export type ShelfDividerSlot = { kind: 'divider'; id: string; label: string; count: number; color: string; icon?: IconName };
export type ShelfItemSlot<T> = { kind: 'item'; id: string; item: T; width: number };
export type ShelfSlot<T> = ShelfDividerSlot | ShelfItemSlot<T>;
export type ShelfRowData<T> = { key: string; slots: ShelfSlot<T>[]; last: boolean };

export const SPINE_GAP = 2;
export const DIVIDER_WIDTH = 24;
const DIVIDER_SPACE = DIVIDER_WIDTH + 8;
const SIDE_PAD = 6;
export const PLANK = 12;

export type ShelfGroup<T> = { id: string; label?: Omit<ShelfDividerSlot, 'kind' | 'id'>; items: T[] };

/** Packs groups into plank-width rows. Dividers only show when there is more than one group. */
export function packShelf<T>(
  groups: ShelfGroup<T>[],
  rowWidth: number,
  getId: (item: T) => string,
  widthOf: (item: T) => number,
  /** Space kept free at the end of the last row (bookend / decoration). */
  tail = 0,
): ShelfRowData<T>[] {
  const avail = Math.max(80, rowWidth - SIDE_PAD * 2);
  const slots: ShelfSlot<T>[] = [];
  const showDividers = groups.filter((g) => g.items.length > 0).length > 1;
  for (const g of groups) {
    if (!g.items.length) continue;
    if (showDividers && g.label) slots.push({ kind: 'divider', id: `divider:${g.id}`, ...g.label });
    for (const item of g.items) slots.push({ kind: 'item', id: getId(item), item, width: widthOf(item) });
  }
  const rows: ShelfRowData<T>[] = [];
  let row: ShelfSlot<T>[] = [];
  let used = 0;
  for (const s of slots) {
    const w = (s.kind === 'divider' ? DIVIDER_SPACE : s.width) + SPINE_GAP;
    if (row.length && used + w > avail) {
      rows.push({ key: row[0]!.id, slots: row, last: false });
      row = [];
      used = 0;
    }
    row.push(s);
    used += w;
  }
  if (row.length) rows.push({ key: row[0]!.id, slots: row, last: false });
  if (rows.length) {
    const lastRow = rows[rows.length - 1]!;
    const lastUsed = lastRow.slots.reduce((n, s) => n + (s.kind === 'divider' ? DIVIDER_SPACE : s.width) + SPINE_GAP, 0);
    if (tail && lastUsed + tail > avail) rows.push({ key: 'tail', slots: [], last: true });
    else lastRow.last = true;
  }
  return rows;
}

/** One plank of the shelf: spines aligned to the wood, with the bookend on the final row. */
export function ShelfRow<T>({
  row,
  height,
  index,
  animate,
  renderSpine,
  label,
  onPick,
  decoration,
}: {
  row: ShelfRowData<T>;
  /** Tallest spine; the row is this plus the plank. */
  height: number;
  index: number;
  /** Slide the spines in (first screenful after a filter change). */
  animate: boolean;
  renderSpine: (item: T) => ReactNode;
  label: (item: T) => string;
  onPick: (item: T) => void;
  decoration?: ReactNode;
}) {
  let i = 0;
  return (
    <View style={{ height: height + PLANK + 14 }}>
      <View style={[styles.rowSpines, { height: height + 14 }]}>
        {row.slots.map((s) => {
          const n = index * 12 + i++;
          const enter = animate ? FadeInRight.duration(420).delay(Math.min(n, 40) * 15) : undefined;
          if (s.kind === 'divider') {
            return (
              <Animated.View key={s.id} entering={enter} style={styles.dividerSlot}>
                <ShelfDivider label={s.label} count={s.count} color={s.color} icon={s.icon} height={Math.round(height * 0.72)} />
              </Animated.View>
            );
          }
          return (
            <Animated.View key={s.id} entering={enter}>
              <Spine label={label(s.item)} onPress={() => onPick(s.item)}>
                {renderSpine(s.item)}
              </Spine>
            </Animated.View>
          );
        })}
        {row.last ? <View style={styles.tail}>{decoration ?? <Bookend />}</View> : null}
      </View>
      <Plank />
    </View>
  );
}

/** The wooden plank: a light top edge, the board, a dark front edge. */
export function Plank({ style }: { style?: StyleProp<ViewStyle> }) {
  const theme = useTheme();
  return (
    <View style={[styles.plank, { backgroundColor: theme.shelf }, style]}>
      <View style={[styles.plankTop, { backgroundColor: theme.shelfTop }]} />
      <View style={[styles.plankEdge, { backgroundColor: theme.shelfEdge }]} />
    </View>
  );
}

export function Bookend() {
  const theme = useTheme();
  return (
    <View style={[styles.bookend, { backgroundColor: theme.bookend }]}>
      <View style={styles.bookendShade} />
    </View>
  );
}

/** A spine button: lifts off the plank while pressed (the web hover lift). */
function Spine({ children, label, onPress }: { children: ReactNode; label: string; onPress: () => void }) {
  const lift = useSharedValue(0);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: lift.get() }] }));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint="Takes it down from the shelf"
      onPressIn={() => lift.set(withTiming(-10, { duration: 150 }))}
      onPressOut={() => lift.set(withSpring(0, { damping: 14, stiffness: 260 }))}
      onPress={onPress}>
      <Animated.View style={style}>{children}</Animated.View>
    </Pressable>
  );
}

/** A slim card standing between groups: a coloured tab, the name running up the card. */
export function ShelfDivider({ label, count, color, icon, height }: { label: string; count: number; color: string; icon?: IconName; height: number }) {
  const theme = useTheme();
  return (
    <View
      accessible
      accessibilityLabel={`${label}, ${count}`}
      style={[styles.divider, { height, backgroundColor: theme.surface, borderColor: theme.border }]}>
      <View style={[styles.dividerTab, { backgroundColor: color }]}>{icon ? <Ionicons name={icon} size={12} color="#fff" /> : null}</View>
      <VerticalText length={height - 28} thickness={DIVIDER_WIDTH}>
        <Text numberOfLines={1} style={[styles.dividerText, { color: theme.text }]}>
          {label.toUpperCase()}
          <Text style={{ color: theme.textSecondary }}>{`  ${count}`}</Text>
        </Text>
      </VerticalText>
    </View>
  );
}

/**
 * Text running up a spine (reads bottom to top, like the web's rotated `writing-mode`). The box is
 * laid out `length` wide and turned a quarter, so it fills a `thickness`-wide, `length`-tall slot.
 */
export function VerticalText({ length, thickness, children, style }: { length: number; thickness: number; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ width: thickness, height: length, alignItems: 'center', justifyContent: 'center' }, style]}>
      <View style={{ width: length, height: thickness, alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '-90deg' }] }}>
        {children}
      </View>
    </View>
  );
}

/** An empty plank with a lone bookend, for an empty shelf. */
export function EmptyShelf({ title, hint }: { title: string; hint: string }) {
  const theme = useTheme();
  return (
    <View style={styles.empty}>
      <View style={styles.emptyShelf}>
        <View style={[styles.rowSpines, { height: 90 }]}>
          <Bookend />
        </View>
        <Plank />
      </View>
      <Text style={[styles.emptyTitle, { color: theme.textSoft }]}>{title}</Text>
      <Text style={[styles.emptyHint, { color: theme.textSecondary }]}>{hint}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  rowSpines: { flexDirection: 'row', alignItems: 'flex-end', gap: SPINE_GAP, paddingHorizontal: SIDE_PAD },
  dividerSlot: { marginHorizontal: 4 },
  tail: { marginLeft: 'auto', paddingRight: 4 },
  plank: { height: PLANK, justifyContent: 'space-between', borderRadius: 1 },
  plankTop: { height: 2 },
  plankEdge: { height: 2 },
  bookend: { width: 18, height: 64, borderTopLeftRadius: 9, borderTopRightRadius: 9, borderBottomLeftRadius: 2, borderBottomRightRadius: 2, overflow: 'hidden' },
  bookendShade: { position: 'absolute', right: 0, top: 0, bottom: 0, width: 7, backgroundColor: 'rgba(0,0,0,0.14)' },
  divider: {
    width: DIVIDER_WIDTH,
    alignItems: 'center',
    borderTopLeftRadius: 3,
    borderTopRightRadius: 3,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  dividerTab: { width: '100%', height: 24, alignItems: 'center', justifyContent: 'center' },
  dividerText: { fontFamily: Type.sansSemiBold, fontSize: 9.5, letterSpacing: 0.8 },
  empty: { alignItems: 'center', paddingVertical: 32, paddingHorizontal: 24 },
  emptyShelf: { alignSelf: 'stretch' },
  emptyTitle: { marginTop: 28, fontFamily: Type.displayItalic, fontSize: 24, lineHeight: 30 },
  emptyHint: { marginTop: 6, fontFamily: Type.sans, fontSize: 14, lineHeight: 20, textAlign: 'center', maxWidth: 300 },
});
