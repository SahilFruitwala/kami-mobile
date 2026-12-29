import { router } from 'expo-router';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useOpenReviewWeek } from '@/hooks/use-compass';
import { useDbQuery } from '@/hooks/use-library';
import { useReadingWeek } from '@/hooks/use-reading-week';
import { useTheme } from '@/hooks/use-theme';
import { countItems } from '@/lib/db/items';
import { countedFromNote, nothingToTell, weekSentence } from '@/lib/week-words';

/** Two lines of `small` text: most sentences fit, and the list below doesn't move when one arrives. */
const TWO_LINES = 40;

/** "This week": a sentence about what the reader did since their week began. */
export function ThisWeek() {
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  const { data: saved } = useDbQuery(countItems, [], ['items']);
  const { data: week, isError, offline, refetch } = useReadingWeek();
  const review = useOpenReviewWeek();

  // A server that doesn't count weeks yet.
  if (week === null) return null;
  // Nothing saved and nothing done: the empty list already says how to begin.
  if (saved === 0 && (!week || nothingToTell(week))) return null;

  return (
    <View style={styles.section}>
      <View style={styles.head}>
        <ThemedText type="smallBold" accessibilityRole="header">
          This week
        </ThemedText>
        {week && review ? (
          <Pressable accessibilityRole="link" onPress={() => router.navigate({ pathname: '/compass', params: { review: String(Date.now()) } })} style={({ pressed }) => [styles.link, pressed && styles.pressed]}>
            <ThemedText type="smallBold" themeColor="accent">
              {review < week.weekStart ? "Last week's review" : 'Weekly review'} →
            </ThemedText>
          </Pressable>
        ) : null}
      </View>
      <View style={{ minHeight: TWO_LINES * fontScale }}>
        {week ? (
          <>
            <ThemedText type="small" themeColor="textSecondary">
              {weekSentence(week)}
            </ThemedText>
            {week.countedFrom ? (
              <ThemedText type="caption" themeColor="textSecondary" style={styles.note}>
                {countedFromNote(week.countedFrom)}
              </ThemedText>
            ) : null}
          </>
        ) : offline ? (
          <ThemedText type="small" themeColor="textSecondary">
            This will fill in when you&apos;re back online.
          </ThemedText>
        ) : isError ? (
          <Pressable accessibilityRole="button" hitSlop={Spacing.two} onPress={() => void refetch()} style={({ pressed }) => pressed && styles.pressed}>
            <ThemedText type="small" themeColor="textSecondary">
              This week couldn&apos;t be looked up.{' '}
              <ThemedText type="smallBold" themeColor="accent">
                Try again
              </ThemedText>
            </ThemedText>
          </Pressable>
        ) : (
          <View accessible accessibilityRole="progressbar" accessibilityLabel="Looking up your week…" style={styles.wait}>
            <View style={[styles.bar, { backgroundColor: theme.backgroundElement }]} />
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { paddingHorizontal: Spacing.three, paddingBottom: Spacing.three },
  // As tall as the link, which comes and goes.
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.three, minHeight: 44 },
  link: { minHeight: 44, justifyContent: 'center' },
  pressed: { opacity: 0.6 },
  note: { marginTop: Spacing.one },
  wait: { paddingTop: Spacing.one },
  bar: { height: 14, width: '75%', borderRadius: 6 },
});
