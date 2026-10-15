import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState, type ReactNode } from 'react';
import {
  Animated,
  Easing,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  useWindowDimensions,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { MaxContentWidth, Radius, Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { ThemedText } from './themed-text';

export type IconName = keyof typeof Ionicons.glyphMap;

/**
 * Page wrapper: safe area and the Gloss page header — a small eyebrow (icon + label), a large serif
 * title, an optional serif one-liner and stats line, with actions on the right.
 */
export function Screen({
  title,
  eyebrow,
  icon,
  description,
  stats,
  right,
  children,
  scroll = false,
}: {
  title?: string;
  eyebrow?: string;
  icon?: IconName;
  description?: string;
  stats?: StatPart[];
  right?: ReactNode;
  children: ReactNode;
  scroll?: boolean;
}) {
  const theme = useTheme();
  const Body = scroll ? ScrollView : View;

  return (
    <SafeAreaView edges={['top']} style={[styles.flex, { backgroundColor: theme.background }]}>
      <View style={styles.page}>
        {title ? <PageHeader title={title} eyebrow={eyebrow} icon={icon} description={description} stats={stats} right={right} /> : null}
        <Body style={styles.flex} {...(scroll ? { contentContainerStyle: styles.scrollContent } : {})}>
          {children}
        </Body>
      </View>
    </SafeAreaView>
  );
}

/** The Gloss page header on its own, for screens that scroll it away with their list. */
export function PageHeader({
  title,
  eyebrow,
  icon,
  description,
  stats,
  right,
}: {
  title: string;
  eyebrow?: string;
  icon?: IconName;
  description?: string;
  stats?: StatPart[];
  right?: ReactNode;
}) {
  const theme = useTheme();
  return (
    <View style={styles.header}>
      {eyebrow ? (
        <View style={styles.eyebrow}>
          {icon ? <Ionicons name={icon} size={15} color={theme.textSecondary} /> : null}
          <ThemedText type="small" themeColor="textSecondary">
            {eyebrow}
          </ThemedText>
        </View>
      ) : null}
      <View style={styles.titleRow}>
        <ThemedText type={eyebrow ? 'display' : 'title'} style={styles.flex} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} accessibilityRole="header">
          {title}
        </ThemedText>
        {right ? <View style={styles.row}>{right}</View> : null}
      </View>
      {description ? (
        <ThemedText type="serif" themeColor="textSoft" style={styles.description}>
          {description}
        </ThemedText>
      ) : null}
      {stats?.length ? <Stats parts={stats} /> : null}
    </View>
  );
}

export type StatPart = { value: string | number; label: string };

/** "101 essays · 10 tags · 35 hours" — numbers in ink, labels muted. */
export function Stats({ parts }: { parts: StatPart[] }) {
  const theme = useTheme();
  return (
    <ThemedText type="small" themeColor="textSecondary" style={styles.stats}>
      {parts.map((p, i) => (
        <ThemedText key={p.label} type="small" themeColor="textSecondary">
          {i > 0 ? '\u00A0· ' : ''}
          <ThemedText type="smallBold" style={{ color: theme.text, fontVariant: ['tabular-nums'] }}>
            {p.value}
          </ThemedText>{' '}
          {p.label}
        </ThemedText>
      ))}
    </ThemedText>
  );
}

export function IconButton({
  name,
  onPress,
  label,
  active,
  color,
}: {
  name: IconName;
  onPress: () => void;
  label: string;
  active?: boolean;
  color?: string;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      onPress={onPress}
      style={({ pressed }) => [styles.iconBtn, pressed && { opacity: 0.5 }]}>
      <Ionicons name={name} size={22} color={color ?? (active ? theme.accent : theme.text)} />
    </Pressable>
  );
}

/**
 * Gloss filter chip: a paper pill that fills with ink (or a tag's dark shade) when selected, with an
 * optional icon bubble and a muted count.
 */
export function Chip({
  label,
  selected,
  onPress,
  count,
  icon,
  color,
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  count?: number;
  icon?: IconName;
  /** Selected fill and icon tint (a tag family). Defaults to ink. */
  color?: { dark: string; tint: string };
}) {
  const theme = useTheme();
  const fill = color?.dark ?? theme.accent;
  const fg = selected ? (color ? '#F6F1DE' : theme.onAccent) : theme.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      accessibilityLabel={count != null ? `${label}, ${count}` : label}
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        icon ? styles.chipWithIcon : null,
        {
          backgroundColor: selected ? fill : theme.surface,
          borderColor: selected ? fill : theme.border,
          transform: [{ scale: pressed ? 0.97 : 1 }],
        },
      ]}>
      {icon ? (
        <View style={[styles.chipIcon, !selected && color ? { backgroundColor: color.tint } : null]}>
          <Ionicons name={icon} size={12} color={selected ? fg : (color?.dark ?? theme.textSecondary)} />
        </View>
      ) : null}
      <ThemedText type="smallBold" style={{ color: fg }} numberOfLines={1}>
        {label}
      </ThemedText>
      {count != null ? (
        <ThemedText type="small" style={{ color: selected ? fg : theme.textSecondary, opacity: selected ? 0.65 : 1, fontVariant: ['tabular-nums'] }}>
          {count}
        </ThemedText>
      ) : null}
    </Pressable>
  );
}

/** Gloss segmented control: a sunken pill track with the selected option raised on paper. */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  size,
  stretch,
}: {
  value: T;
  options: { id: T; label: string; icon?: IconName }[];
  onChange: (next: T) => void;
  label: string;
  size?: 'sm';
  /** Fill the row, options sharing the width. */
  stretch?: boolean;
}) {
  const theme = useTheme();
  const sm = size === 'sm';
  return (
    <View accessibilityRole="tablist" accessibilityLabel={label} style={[styles.seg, sm && styles.segSm, stretch && styles.segStretch, { backgroundColor: theme.border }]}>
      {options.map((o) => {
        const on = value === o.id;
        return (
          <Pressable
            key={o.id}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => !on && onChange(o.id)}
            style={[
              styles.segItem,
              sm && styles.segItemSm,
              stretch && styles.flex,
              on && [styles.segOn, { backgroundColor: theme.surface, shadowColor: '#211E17' }],
            ]}>
            {o.icon ? <Ionicons name={o.icon} size={sm ? 13 : 15} color={on ? theme.text : theme.textSecondary} /> : null}
            <ThemedText type="smallBold" numberOfLines={1} style={[sm && styles.segTextSm, { color: on ? theme.text : theme.textSecondary }]}>
              {o.label}
            </ThemedText>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Gloss search field: magnifier, paper fill, a clear button once there is text. */
export function SearchField({ value, onChangeText, placeholder, ...rest }: Omit<TextInputProps, 'style'> & { value: string; onChangeText: (v: string) => void }) {
  const theme = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <View style={[styles.search, { backgroundColor: theme.surface, borderColor: focused ? theme.text : theme.border }]}>
      <Ionicons name="search" size={16} color={theme.textSecondary} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={theme.textSecondary}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        accessibilityLabel={placeholder}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={[styles.searchInput, { color: theme.text }]}
        {...rest}
      />
      {value ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Clear search" hitSlop={10} onPress={() => onChangeText('')}>
          <Ionicons name="close-circle" size={17} color={theme.textSecondary} />
        </Pressable>
      ) : null}
    </View>
  );
}

export function ChipRow({ children }: { children: ReactNode }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipRowScroll} contentContainerStyle={styles.chipRow}>
      {children}
    </ScrollView>
  );
}

export function Empty({ icon, title, hint }: { icon: IconName; title: string; hint?: string }) {
  const theme = useTheme();
  return (
    <View style={styles.empty}>
      <Ionicons name={icon} size={34} color={theme.textFaint} />
      <ThemedText type="heading" style={styles.emptyTitle}>
        {title}
      </ThemedText>
      {hint ? (
        <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
          {hint}
        </ThemedText>
      ) : null}
    </View>
  );
}

/** Shown by server-backed tabs when no account / API address is configured. */
export function NeedsAccount({ what }: { what: string }) {
  return (
    <Empty
      icon="cloud-offline-outline"
      title="Connect your KAMI account"
      hint={`${what} come from your account. Add EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY and EXPO_PUBLIC_API_URL to .env and sign in.`}
    />
  );
}

/** A slim one-line status strip (sync state, offline, etc.). */
export function Notice({ icon, text }: { icon: IconName; text: string }) {
  const theme = useTheme();
  return (
    <View style={styles.notice}>
      <Ionicons name={icon} size={14} color={theme.textSecondary} />
      <ThemedText type="caption" themeColor="textSecondary">
        {text}
      </ThemedText>
    </View>
  );
}

export function Button({
  label,
  onPress,
  kind = 'primary',
  disabled,
  style,
  icon,
}: {
  label: string;
  onPress: () => void;
  /** primary = ink pill, plain = paper pill with a hairline, danger = tinted red. */
  kind?: 'primary' | 'plain' | 'danger';
  disabled?: boolean;
  style?: ViewStyle;
  icon?: IconName;
}) {
  const theme = useTheme();
  const bg = kind === 'primary' ? theme.accent : kind === 'danger' ? theme.danger + '1A' : theme.surface;
  const fg = kind === 'primary' ? theme.onAccent : kind === 'danger' ? theme.danger : theme.text;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        kind === 'plain' && { borderWidth: 1, borderColor: theme.border },
        { backgroundColor: bg, opacity: disabled ? 0.4 : pressed ? 0.8 : 1, transform: [{ scale: pressed ? 0.98 : 1 }] },
        style,
      ]}>
      {icon ? <Ionicons name={icon} size={16} color={fg} /> : null}
      <ThemedText type="smallBold" style={{ color: fg }}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

export function Field(props: TextInputProps) {
  const theme = useTheme();
  return (
    <TextInput
      placeholderTextColor={theme.textSecondary}
      autoCapitalize="none"
      autoCorrect={false}
      {...props}
      style={[
        styles.field,
        { color: theme.text, backgroundColor: theme.surface, borderColor: theme.border },
        props.style,
      ]}
    />
  );
}

/**
 * Bottom sheet. The scrim fades in on its own while the panel slides up, so the page behind is
 * only lightly dimmed (never slid along with the panel). Lifts above the keyboard and scrolls
 * when its content is taller than the screen. Inherits a `ThemeOverride` (e.g. the reader's paper tone).
 */
export function Sheet({
  visible,
  onClose,
  title,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [mounted, setMounted] = useState(visible);
  const [progress] = useState(() => new Animated.Value(0));
  // With Reduce Motion on, the panel fades in place instead of sliding.
  const reduceMotion = useReducedMotion();
  if (visible && !mounted) setMounted(true);

  useEffect(() => {
    if (!mounted) return;
    Animated.timing(progress, {
      toValue: visible ? 1 : 0,
      duration: reduceMotion ? 150 : visible ? 260 : 180,
      easing: visible ? Easing.out(Easing.cubic) : Easing.in(Easing.cubic),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished && !visible) setMounted(false);
    });
  }, [visible, mounted, progress, reduceMotion]);

  const translateY = reduceMotion ? 0 : progress.interpolate({ inputRange: [0, 1], outputRange: [height, 0] });

  return (
    <Modal visible={mounted} transparent animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.sheetRoot}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: theme.background + 'B3', opacity: progress }]}>
          <Pressable style={styles.flex} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" />
        </Animated.View>
        <Animated.View
          style={[
            styles.sheet,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
              shadowColor: '#211E17',
              maxHeight: height * 0.85,
              opacity: reduceMotion ? progress : 1,
              transform: [{ translateY }],
            },
          ]}>
          <View style={[styles.grabber, { backgroundColor: theme.textSecondary }]} />
          <View style={styles.sheetHeader}>
            <ThemedText type="heading">{title}</ThemedText>
            <IconButton name="close" label="Close" color={theme.textSecondary} onPress={onClose} />
          </View>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            bounces={false}
            contentContainerStyle={[styles.sheetBody, { paddingBottom: Math.max(insets.bottom, Spacing.three) + Spacing.two }]}>
            {children}
          </ScrollView>
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** A thin progress track. `value` is 0..1; `color` defaults to the accent. */
export function ProgressBar({ value, height = 3, color }: { value: number; height?: number; color?: string }) {
  const theme = useTheme();
  const pct = Math.min(1, Math.max(0, value)) * 100;
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(pct) }}
      style={[styles.track, { height, borderRadius: height / 2, backgroundColor: theme.backgroundSelected }]}>
      <View style={{ height, width: `${pct}%`, backgroundColor: color ?? theme.accent }} />
    </View>
  );
}

const styles = StyleSheet.create({
  notice: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  track: { overflow: 'hidden' },
  flex: { flex: 1 },
  page: { flex: 1, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center' },
  header: { paddingHorizontal: Spacing.three, paddingTop: Spacing.three, paddingBottom: Spacing.two },
  eyebrow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: Spacing.one },
  titleRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: Spacing.two },
  description: { fontFamily: Type.display, marginTop: Spacing.two },
  stats: { marginTop: Spacing.two },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  scrollContent: { padding: Spacing.three, gap: Spacing.three },
  iconBtn: { padding: Spacing.one },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    height: 34,
    paddingHorizontal: 13,
    borderRadius: Radius.pill,
    borderWidth: 1,
  },
  chipWithIcon: { paddingLeft: 7 },
  chipIcon: { width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  seg: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 2, height: 40, padding: 3, borderRadius: Radius.pill },
  segSm: { height: 34 },
  segStretch: { alignSelf: 'stretch' },
  segItem: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, height: 34, paddingHorizontal: 14, borderRadius: Radius.pill },
  segItemSm: { height: 28, paddingHorizontal: 11 },
  segTextSm: { fontSize: 13 },
  segOn: { shadowOpacity: 0.1, shadowRadius: 2, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  search: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, height: 42, paddingLeft: 12, paddingRight: 10, borderRadius: Radius.field, borderWidth: 1 },
  searchInput: { flex: 1, fontFamily: Type.sans, fontSize: 15, paddingVertical: 0 },
  emptyTitle: { fontFamily: Type.displayItalic, textAlign: 'center' },
  chipRowScroll: { flexGrow: 0, flexShrink: 0 },
  chipRow: { gap: Spacing.two, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two },
  empty: { alignItems: 'center', justifyContent: 'center', gap: Spacing.two, padding: Spacing.five, flex: 1 },
  center: { textAlign: 'center' },
  button: { flexDirection: 'row', gap: 8, minHeight: 44, paddingVertical: 11, paddingHorizontal: 20, borderRadius: Radius.pill, alignItems: 'center', justifyContent: 'center' },
  field: { borderWidth: 1, borderRadius: Radius.field, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, fontFamily: Type.sans },
  sheetRoot: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    borderTopLeftRadius: Radius.xl,
    borderTopRightRadius: Radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: 0,
    shadowOpacity: 0.18,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: -6 },
    elevation: 12,
  },
  grabber: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, marginTop: Spacing.two, opacity: 0.4 },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: Spacing.four,
    paddingRight: Spacing.three,
    paddingTop: Spacing.two,
  },
  sheetBody: { paddingHorizontal: Spacing.four, paddingTop: Spacing.two, gap: Spacing.three },
});
