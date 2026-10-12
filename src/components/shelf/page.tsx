import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, withTiming } from 'react-native-reanimated';

import { Fonts } from '@/constants/theme';
import type { Family } from '@/constants/shelf';
import { Rise } from './take-down';

/** The open book's right-hand page is physical paper: it stays light in dark mode too. */
const INK = '#211E17';
const MUTED = '#8A857A';
const LINE = '#E7E4DC';

export function PageChips({ i, family, label, extra }: { i: number; family: Family; label: string | null; extra: string[] }) {
  return (
    <Rise i={i}>
      <View style={s.chips}>
        {label ? (
          <View style={[s.topic, { backgroundColor: family.dark }]}>
            <Text style={s.topicText}>{label}</Text>
          </View>
        ) : null}
        {extra.filter(Boolean).map((e) => (
          <Text key={e} style={s.muted}>
            {e}
          </Text>
        ))}
      </View>
    </Rise>
  );
}

export function PageTitle({ i, title, byline }: { i: number; title: string; byline: string | null }) {
  return (
    <>
      <Rise i={i}>
        <Text style={s.title}>{title}</Text>
      </Rise>
      {byline ? (
        <Rise i={i + 1}>
          <Text style={s.byline}>{byline}</Text>
        </Rise>
      ) : null}
      <Rise i={i + 1}>
        <Text style={s.ornament}>❧</Text>
      </Rise>
    </>
  );
}

export function PageSummary({ i, text }: { i: number; text: string | null }) {
  if (!text) return null;
  return (
    <Rise i={i}>
      <Text style={s.summary} numberOfLines={5}>
        {text}
      </Text>
    </Rise>
  );
}

/** Divider + progress label ("Not started", "38% read", "4 / 10 episodes"). */
export function PageProgress({ i, label, pct, family }: { i: number; label: string; pct: number | null; family: Family }) {
  return (
    <Rise i={i}>
      <View style={s.divider} />
      <Text style={s.progressLabel}>{label}</Text>
      {pct != null && pct > 0 ? (
        <View style={s.track}>
          <View style={{ height: 3, width: `${Math.min(100, pct)}%`, backgroundColor: family.mid }} />
        </View>
      ) : null}
    </Rise>
  );
}

/** Full-width ink pill. Switches to a spinner in place while it loads; width never changes. */
export function PageCta({ i, label, busyLabel, busy, onPress }: { i: number; label: string; busyLabel: string; busy: boolean; onPress: () => void }) {
  const bg = useAnimatedStyle(() => ({ backgroundColor: withTiming(busy ? 'rgba(33,30,23,0.75)' : INK, { duration: 100 }) }), [busy]);
  return (
    <Rise i={i}>
      <Pressable accessibilityRole="button" accessibilityState={{ busy }} disabled={busy} onPress={onPress}>
        {({ pressed }) => (
          <Animated.View style={[s.cta, bg]}>
            {busy ? (
              <>
                <ActivityIndicator size="small" color="#FFFFFF" />
                <Text style={s.ctaText}>{busyLabel}</Text>
              </>
            ) : (
              <>
                <Text style={s.ctaText}>{label}</Text>
                <Text style={[s.ctaText, { transform: [{ translateX: pressed ? 3 : 0 }] }]}>→</Text>
              </>
            )}
          </Animated.View>
        )}
      </Pressable>
    </Rise>
  );
}

export type PageAction = { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void; active?: boolean };

/** Small actions row (favourite, archive, mark watched…). */
export function PageActions({ i, actions }: { i: number; actions: PageAction[] }) {
  return (
    <Rise i={i}>
      <View style={s.actions}>
        {actions.map((a) => (
          <Pressable key={a.label} accessibilityRole="button" accessibilityLabel={a.label} onPress={a.onPress} style={({ pressed }) => [s.action, pressed && { opacity: 0.5 }]}>
            <Ionicons name={a.icon} size={18} color={a.active ? '#B8443A' : INK} />
            <Text style={s.actionText}>{a.label}</Text>
          </Pressable>
        ))}
      </View>
    </Rise>
  );
}

/** Source on the left, "Put it back" on the right. */
export function PageFooter({ i, source, onSource, onPutBack }: { i: number; source: string | null; onSource?: () => void; onPutBack: () => void }) {
  return (
    <Rise i={i}>
      <View style={s.footer}>
        {source ? (
          <Pressable onPress={onSource} disabled={!onSource} hitSlop={8} style={s.flex}>
            <Text numberOfLines={1} style={s.muted}>
              {source}
              {onSource ? ' ↗' : ''}
            </Text>
          </Pressable>
        ) : (
          <View style={s.flex} />
        )}
        <Pressable accessibilityRole="button" onPress={onPutBack} hitSlop={8}>
          <Text style={s.putBack}>Put it back</Text>
        </Pressable>
      </View>
    </Rise>
  );
}

export function PageBody({ children }: { children: ReactNode }) {
  return <View style={s.body}>{children}</View>;
}

const s = StyleSheet.create({
  flex: { flex: 1 },
  body: { gap: 10 },
  chips: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  topic: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  topicText: { color: '#F6F1DE', fontSize: 12, fontWeight: '600' },
  muted: { color: MUTED, fontSize: 13 },
  title: { color: INK, fontFamily: Fonts.serif, fontSize: 26, lineHeight: 30 },
  byline: { color: INK, fontFamily: Fonts.serif, fontStyle: 'italic', fontSize: 16, lineHeight: 21 },
  ornament: { color: MUTED, fontSize: 16, textAlign: 'center' },
  summary: { color: INK, fontFamily: Fonts.serif, fontSize: 16, lineHeight: 24 },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: LINE, marginVertical: 6 },
  progressLabel: { color: MUTED, fontSize: 13 },
  track: { height: 3, borderRadius: 2, overflow: 'hidden', backgroundColor: LINE, marginTop: 6 },
  cta: { height: 52, borderRadius: 999, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 4 },
  ctaText: { color: '#FFFFFF', fontSize: 16, fontWeight: '600' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  action: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 999, borderWidth: 1, borderColor: LINE },
  actionText: { color: INK, fontSize: 13 },
  footer: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 4 },
  putBack: { color: INK, fontSize: 14, fontWeight: '600' },
});
