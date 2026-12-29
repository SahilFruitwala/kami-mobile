import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { showToast } from '@/components/toast';
import { Button } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useUpNext } from '@/hooks/use-collections';
import { useTheme } from '@/hooks/use-theme';
import type { ItemSummary } from '@/lib/db/items';
import { formatMinutes } from '@/lib/format';
import { setArchived } from '@/lib/library-actions';

/** Articles shown after the lead. */
const QUEUE = 4;

const open = (item: ItemSummary) => router.push({ pathname: '/article/[id]', params: { id: item.id } });
const byline = (item: ItemSummary) => [item.author || item.siteName, formatMinutes(item.readingMinutes)].filter(Boolean).join(' · ');

/** The Up Next collection at the top of the Library: the next unread article, then what follows. Nothing when there is none. */
export function UpNext() {
  const theme = useTheme();
  const { data: plan } = useUpNext();
  if (!plan) return null;
  const { collection, unread, minutes, loading } = plan;
  const [lead, ...rest] = unread;

  const archive = () => {
    void setArchived([lead.id], true);
    showToast('Archived', { label: 'Undo', onPress: () => void setArchived([lead.id], false) });
  };

  return (
    <View style={[styles.card, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
      <Pressable accessibilityRole="button" onPress={() => open(lead)} style={({ pressed }) => [styles.lead, pressed && styles.pressed]}>
        <ThemedText type="caption" style={{ color: theme.accent }}>
          Up next from {collection.name}
        </ThemedText>
        <ThemedText type="heading" numberOfLines={3}>
          {lead.title}
        </ThemedText>
        {lead.excerpt ? (
          <ThemedText type="small" themeColor="textSecondary" numberOfLines={2}>
            {lead.excerpt}
          </ThemedText>
        ) : null}
        <ThemedText type="caption" themeColor="textSecondary" numberOfLines={1}>
          {byline(lead)}
        </ThemedText>
      </Pressable>
      <View style={styles.actions}>
        <Button label="Start reading" onPress={() => open(lead)} style={styles.flex} />
        <Button label="Archive" kind="plain" icon="archive-outline" onPress={archive} style={{ backgroundColor: theme.backgroundSelected }} />
      </View>
      {rest.slice(0, QUEUE).map((item, i) => (
        <Pressable
          key={item.id}
          accessibilityRole="button"
          onPress={() => open(item)}
          style={({ pressed }) => [styles.row, { borderTopColor: theme.border }, pressed && styles.pressed]}>
          <ThemedText type="serif" themeColor="textSecondary" style={styles.number}>
            {i + 1}
          </ThemedText>
          <View style={styles.flex}>
            <ThemedText type="smallBold" numberOfLines={2}>
              {item.title}
            </ThemedText>
            <ThemedText type="caption" themeColor="textSecondary" numberOfLines={1}>
              {byline(item)}
            </ThemedText>
          </View>
        </Pressable>
      ))}
      <Pressable
        accessibilityRole="button"
        onPress={() => router.push({ pathname: '/collections/[id]', params: { id: collection.id } })}
        style={({ pressed }) => [styles.row, { borderTopColor: theme.border }, pressed && styles.pressed]}>
        <ThemedText type="smallBold" numberOfLines={1} style={[styles.flex, { color: theme.accent }]}>
          Open {collection.name}
        </ThemedText>
        {loading === 0 ? (
          <ThemedText type="caption" themeColor="textSecondary">
            ~{formatMinutes(minutes)} to go
          </ThemedText>
        ) : null}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pressed: { opacity: 0.6 },
  card: {
    marginHorizontal: Spacing.three,
    marginBottom: Spacing.three,
    borderRadius: Radius.lg,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
  },
  lead: { padding: Spacing.three, gap: Spacing.one },
  actions: { flexDirection: 'row', gap: Spacing.two, paddingHorizontal: Spacing.three, paddingBottom: Spacing.three },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    minHeight: 48,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  number: { width: 20, textAlign: 'center' },
});
