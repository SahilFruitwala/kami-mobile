import { StyleSheet, View } from 'react-native';
import Animated, { FadeInDown, FadeOutDown, ReduceMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Button, Chip } from '@/components/ui';
import { MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { useCompass } from '@/hooks/use-compass';
import { useCreateLink, useLinkNotices, useLinkSuggestions, useRemoveLink, useSetLinkMode, useSourceLinks } from '@/hooks/use-reading-links';
import { useTheme } from '@/hooks/use-theme';
import { ApiError } from '@/lib/api/client';
import { describeError } from '@/lib/api/errors';
import type { LinkMode, LinkSourceType, ReadingLink } from '@/lib/api/reading-links';
import { describeNotice, eventKey } from '@/lib/reading-links';

type ShelfSource = Exclude<LinkSourceType, 'folder'>;

/** How each shelf talks about the update that counts, and about finishing. */
const WORDS: Record<ShelfSource, { update: string; finish: string }> = {
  book: { update: 'you update this book', finish: 'you finish this book' },
  tv: { update: 'you tick an episode', finish: 'you finish this series' },
  movie: { update: 'you watch this movie', finish: 'you watch this movie' },
};

const MODES: { mode: Exclude<LinkMode, 'off'>; label: string; hint: (when: string) => string }[] = [
  { mode: 'ask', label: 'Ask me', hint: (when) => `Offers to count it when ${when}` },
  { mode: 'auto', label: 'Automatic', hint: (when) => `Counts it when ${when}, with Undo` },
];

/** Servers from before series and movie links reject the type. */
const unsupported = (err: unknown) => err instanceof ApiError && (err.status === 400 || err.status === 404);

/** What the last update did for linked habits and milestones, with Undo or Yes. */
function LinkNotices({ id, floating = false }: { id: string; floating?: boolean }) {
  const theme = useTheme();
  const { notices, busy, accept, undo, dismiss } = useLinkNotices(id);
  return notices.map((n) => (
    <Animated.View
      key={eventKey(n.event)}
      entering={floating ? FadeInDown.duration(220).reduceMotion(ReduceMotion.System) : undefined}
      exiting={floating ? FadeOutDown.duration(160).reduceMotion(ReduceMotion.System) : undefined}
      accessibilityLiveRegion="polite"
      style={[styles.card, { backgroundColor: theme.backgroundElement, borderColor: theme.border }, floating && styles.lifted]}>
      <ThemedText>{describeNotice(n)}</ThemedText>
      <View style={styles.actions}>
        <Button
          kind="plain"
          label={n.kind === 'applied' ? 'Undo' : 'Yes'}
          disabled={busy}
          onPress={() => void (n.kind === 'applied' ? undo(n.event) : accept(n.event))}
          style={styles.flex}
        />
        <Button kind="plain" label={n.kind === 'applied' ? 'OK' : 'Not now'} disabled={busy} onPress={() => dismiss(n.event)} style={styles.flex} />
      </View>
    </Animated.View>
  ));
}

/**
 * A series' notices, kept at the bottom of the screen until answered. Ticks happen up in a long
 * episode list, which must not jump under your finger, nor leave the notice out of sight. Mount it
 * outside the page's scroll view.
 */
export function FloatingLinkNotices({ id }: { id: string }) {
  const insets = useSafeAreaInsets();
  return (
    <View pointerEvents="box-none" style={[styles.floating, { paddingBottom: insets.bottom + Spacing.three }]}>
      <View pointerEvents="box-none" style={styles.floatingColumn}>
        <LinkNotices id={id} floating />
      </View>
    </View>
  );
}

/**
 * Which Compass habits and milestones a book, series or movie counts toward. Optional: without
 * links it never touches anything. A series' notices are shown by `FloatingLinkNotices` instead.
 */
export function ShelfHabitLinks({ type, id }: { type: ShelfSource; id: string }) {
  const theme = useTheme();
  const words = WORDS[type];
  const compass = useCompass();
  const links = useSourceLinks(type, id);
  const create = useCreateLink();
  const setMode = useSetLinkMode();
  const remove = useRemoveLink();
  const offers = useLinkSuggestions(id, type === 'book');

  // Only done / not-done habits can be linked for now, and only unfinished milestones.
  const habits = (compass.data?.habits ?? []).filter((h) => h.kind === 'check');
  const milestones = (compass.data?.goals ?? []).flatMap((g) => g.milestones.filter((m) => !m.done).map((m) => ({ id: m.id, title: m.title, goal: g.name })));
  const targets = (habits.length > 0 || milestones.length > 0) && !(type !== 'book' && unsupported(links.error));

  const byTarget = new Map((links.data ?? []).map((l) => [`${l.targetType}:${l.targetId}`, l]));
  const card = [styles.card, { backgroundColor: theme.backgroundElement, borderColor: theme.border }];

  const row = (targetType: 'habit' | 'milestone', targetId: string, label: string, sub?: string) => {
    const link: ReadingLink | undefined = byTarget.get(`${targetType}:${targetId}`);
    const mode = MODES.find((m) => m.mode === link?.mode);
    return (
      <View key={`${targetType}:${targetId}`} style={styles.target}>
        <View>
          <ThemedText>{label}</ThemedText>
          {sub ? (
            <ThemedText type="caption" themeColor="textSecondary">
              {sub}
            </ThemedText>
          ) : null}
        </View>
        <View style={styles.modes}>
          {link ? (
            <>
              {MODES.map((m) => (
                <Chip key={m.mode} label={m.label} selected={link.mode === m.mode} onPress={() => setMode.mutate({ id: link.id, mode: m.mode })} />
              ))}
              <Chip label="Unlink" onPress={() => remove.mutate(link.id)} />
            </>
          ) : (
            <Chip label="Link" onPress={() => !create.isPending && create.mutate({ sourceType: type, sourceId: id, targetType, targetId })} />
          )}
        </View>
        {mode ? (
          <ThemedText type="caption" themeColor="textSecondary">
            {mode.hint(targetType === 'habit' ? words.update : words.finish)}
          </ThemedText>
        ) : null}
      </View>
    );
  };

  // Linking again resets a link's mode, so nothing is offered until the current links are known.
  const body = links.data ? (
    <>
      {habits.map((h) => row('habit', h.id, h.name))}
      {milestones.length ? (
        <ThemedText type="caption" themeColor="textSecondary">
          MILESTONES · MARKED DONE WHEN {words.finish.toUpperCase()}
        </ThemedText>
      ) : null}
      {milestones.map((m) => row('milestone', m.id, m.title, m.goal))}
    </>
  ) : links.error ? (
    <>
      <ThemedText type="small" themeColor="textSecondary">
        {describeError(links.error)}
      </ThemedText>
      <Button kind="plain" label="Try again" onPress={() => void links.refetch()} />
    </>
  ) : (
    <ThemedText type="small" themeColor="textSecondary">
      Loading…
    </ThemedText>
  );

  return (
    <>
      {type === 'tv' ? null : <LinkNotices id={id} />}
      {targets
        ? offers.suggestions.map((s) => (
            <View key={s.habitId} style={card}>
              <ThemedText>
                Count this toward “{s.habitName}”, like {s.fromTitle}?
              </ThemedText>
              <View style={styles.actions}>
                <Button
                  kind="plain"
                  label="Link"
                  disabled={create.isPending}
                  onPress={() => create.mutate({ sourceType: 'book', sourceId: id, targetType: 'habit', targetId: s.habitId, mode: s.mode })}
                  style={styles.flex}
                />
                <Button kind="plain" label="Not now" onPress={() => offers.dismiss(s.habitId)} style={styles.flex} />
              </View>
            </View>
          ))
        : null}
      {targets ? (
        <View style={card}>
          <ThemedText type="caption" themeColor="textSecondary">
            COUNTS TOWARD · OPTIONAL, YOU CAN ALWAYS TICK A HABIT YOURSELF
          </ThemedText>
          {body}
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: Radius.lg, borderWidth: StyleSheet.hairlineWidth, padding: Spacing.three, gap: Spacing.two },
  lifted: { boxShadow: '0 6px 20px rgba(0, 0, 0, 0.18)' },
  floating: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center', paddingHorizontal: Spacing.three },
  floatingColumn: { width: '100%', maxWidth: MaxContentWidth, gap: Spacing.two },
  target: { gap: Spacing.two },
  modes: { flexDirection: 'row', gap: Spacing.two, flexWrap: 'wrap' },
  actions: { flexDirection: 'row', gap: Spacing.two },
  flex: { flex: 1 },
});
