import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Chip } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useCompass } from '@/hooks/use-compass';
import { describeNotice, useBookLinks, useCreateLink, useLinkNotices, useLinkSuggestions, useRemoveLink, useSetLinkMode } from '@/hooks/use-reading-links';
import { useTheme } from '@/hooks/use-theme';
import type { LinkMode, ReadingLink } from '@/lib/api/reading-links';

const MODES: { mode: Exclude<LinkMode, 'off'>; label: string }[] = [
  { mode: 'ask', label: 'Ask me' },
  { mode: 'auto', label: 'Automatic' },
];

/** What the last update did for linked habits (Undo / Yes), offers from earlier books, and the links themselves. */
export function BookLinks({ bookId }: { bookId: string }) {
  const theme = useTheme();
  const compass = useCompass();
  const links = useBookLinks(bookId);
  const create = useCreateLink();
  const setMode = useSetLinkMode();
  const remove = useRemoveLink();
  const { notices, accept, undo, dismiss } = useLinkNotices(bookId);
  const offers = useLinkSuggestions(bookId);

  // Only done / not-done habits can take a book for now, and only unfinished milestones.
  const habits = (compass.data?.habits ?? []).filter((h) => h.kind === 'check');
  const milestones = (compass.data?.goals ?? []).flatMap((g) => g.milestones.filter((m) => !m.done).map((m) => ({ id: m.id, title: m.title, goal: g.name })));
  if (!habits.length && !milestones.length && !notices.length) return null;

  const byTarget = new Map((links.data ?? []).map((l) => [`${l.targetType}:${l.targetId}`, l]));
  const card = [styles.card, { backgroundColor: theme.backgroundElement, borderColor: theme.border }];

  const row = (targetType: 'habit' | 'milestone', targetId: string, label: string, sub?: string) => {
    const link: ReadingLink | undefined = byTarget.get(`${targetType}:${targetId}`);
    return (
      <View key={`${targetType}:${targetId}`} style={styles.target}>
        <View style={{ flex: 1 }}>
          <ThemedText>{label}</ThemedText>
          {sub ? (
            <ThemedText type="caption" themeColor="textSecondary">
              {sub}
            </ThemedText>
          ) : null}
        </View>
        {link ? (
          <View style={styles.modes}>
            {MODES.map((m) => (
              <Chip key={m.mode} label={m.label} selected={link.mode === m.mode} onPress={() => setMode.mutate({ id: link.id, mode: m.mode })} />
            ))}
            <Chip label="Unlink" onPress={() => remove.mutate(link.id)} />
          </View>
        ) : (
          <Chip label="Link" onPress={() => create.mutate({ sourceType: 'book', sourceId: bookId, targetType, targetId })} />
        )}
      </View>
    );
  };

  return (
    <View style={styles.stack}>
      {notices.map((n) => (
        <View key={n.event.kind === 'habit' ? `${n.event.linkId}:${n.event.day}` : `${n.event.linkId}:m`} style={card}>
          <ThemedText>{describeNotice(n)}</ThemedText>
          <View style={styles.actions}>
            <Button kind="plain" label={n.kind === 'applied' ? 'Undo' : 'Yes'} onPress={() => void (n.kind === 'applied' ? undo(n.event) : accept(n.event))} style={styles.flex} />
            <Button kind="plain" label={n.kind === 'applied' ? 'OK' : 'Not now'} onPress={() => dismiss(n.event)} style={styles.flex} />
          </View>
        </View>
      ))}
      {offers.suggestions.map((s) => (
        <View key={s.habitId} style={card}>
          <ThemedText>
            Count this toward “{s.habitName}”, like {s.fromTitle}?
          </ThemedText>
          <View style={styles.actions}>
            <Button
              kind="plain"
              label="Yes"
              disabled={create.isPending}
              onPress={() => create.mutate({ sourceType: 'book', sourceId: bookId, targetType: 'habit', targetId: s.habitId, mode: s.mode }, { onSuccess: () => offers.dismiss(s.habitId) })}
              style={styles.flex}
            />
            <Button kind="plain" label="Not now" onPress={() => offers.dismiss(s.habitId)} style={styles.flex} />
          </View>
        </View>
      ))}
      {habits.length || milestones.length ? (
        <View style={card}>
          <ThemedText type="caption" themeColor="textSecondary">
            COUNTS TOWARD · OPTIONAL, YOU CAN ALWAYS TICK A HABIT YOURSELF
          </ThemedText>
          {habits.map((h) => row('habit', h.id, h.name))}
          {milestones.map((m) => row('milestone', m.id, m.title, m.goal))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: Spacing.three },
  card: { borderRadius: Radius.lg, borderWidth: StyleSheet.hairlineWidth, padding: Spacing.three, gap: Spacing.two },
  target: { gap: Spacing.two },
  modes: { flexDirection: 'row', gap: Spacing.two, flexWrap: 'wrap' },
  actions: { flexDirection: 'row', gap: Spacing.two },
  flex: { flex: 1 },
});
