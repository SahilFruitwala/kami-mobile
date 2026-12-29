import Ionicons from '@expo/vector-icons/Ionicons';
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

import { MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { ThemedText } from './themed-text';

export type IconName = keyof typeof Ionicons.glyphMap;

/** Page wrapper: safe area, large title, optional right-hand actions. */
export function Screen({
  title,
  right,
  children,
  scroll = false,
}: {
  title?: string;
  right?: ReactNode;
  children: ReactNode;
  scroll?: boolean;
}) {
  const theme = useTheme();
  const Body = scroll ? ScrollView : View;
  return (
    <SafeAreaView edges={['top']} style={[styles.flex, { backgroundColor: theme.background }]}>
      <View style={styles.page}>
        {title ? (
          <View style={styles.header}>
            <ThemedText type="title">{title}</ThemedText>
            <View style={styles.row}>{right}</View>
          </View>
        ) : null}
        <Body style={styles.flex} {...(scroll ? { contentContainerStyle: styles.scrollContent } : {})}>
          {children}
        </Body>
      </View>
    </SafeAreaView>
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

export function Chip({ label, selected, onPress }: { label: string; selected?: boolean; onPress?: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      onPress={onPress}
      style={[
        styles.chip,
        { backgroundColor: selected ? theme.text : theme.backgroundElement, borderColor: theme.border },
      ]}>
      <ThemedText type="small" style={{ color: selected ? theme.background : theme.text }}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

/** `flush` drops the page margin, inside a sheet or page that has its own. */
export function ChipRow({ children, flush }: { children: ReactNode; flush?: boolean }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipRowScroll} contentContainerStyle={[styles.chipRow, flush && styles.chipRowFlush]}>
      {children}
    </ScrollView>
  );
}

export function Empty({ icon, title, hint }: { icon: IconName; title: string; hint?: string }) {
  const theme = useTheme();
  return (
    <View style={styles.empty}>
      <Ionicons name={icon} size={40} color={theme.textSecondary} />
      <ThemedText type="serif">{title}</ThemedText>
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
  kind?: 'primary' | 'plain' | 'danger';
  disabled?: boolean;
  style?: ViewStyle;
  icon?: IconName;
}) {
  const theme = useTheme();
  const bg = kind === 'primary' ? theme.accent : theme.backgroundElement;
  const fg = kind === 'primary' ? theme.onAccent : kind === 'danger' ? theme.danger : theme.text;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: bg, opacity: disabled ? 0.4 : pressed ? 0.7 : 1 },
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
        { color: theme.text, backgroundColor: theme.backgroundElement, borderColor: theme.border },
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
        <Animated.View style={[StyleSheet.absoluteFill, styles.scrim, { opacity: progress }]}>
          <Pressable style={styles.flex} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" />
        </Animated.View>
        <Animated.View
          style={[
            styles.sheet,
            {
              backgroundColor: theme.background,
              borderColor: theme.border,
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
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.three,
    paddingBottom: Spacing.two,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  scrollContent: { padding: Spacing.three, gap: Spacing.three },
  iconBtn: { padding: Spacing.one },
  chip: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: Radius.pill, borderWidth: StyleSheet.hairlineWidth },
  chipRowScroll: { flexGrow: 0, flexShrink: 0 },
  chipRow: { gap: Spacing.two, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two },
  chipRowFlush: { paddingHorizontal: 0 },
  empty: { alignItems: 'center', justifyContent: 'center', gap: Spacing.two, padding: Spacing.five, flex: 1 },
  center: { textAlign: 'center' },
  button: { flexDirection: 'row', gap: 6, paddingVertical: 12, paddingHorizontal: 18, borderRadius: Radius.lg, alignItems: 'center', justifyContent: 'center' },
  field: { borderWidth: StyleSheet.hairlineWidth, borderRadius: Radius.lg, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16 },
  sheetRoot: { flex: 1, justifyContent: 'flex-end' },
  scrim: { backgroundColor: 'rgba(20, 16, 12, 0.28)' },
  sheet: {
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    borderTopLeftRadius: Radius.xl,
    borderTopRightRadius: Radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: 0,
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
