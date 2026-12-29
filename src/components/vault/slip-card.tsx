import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import type { IconName } from '@/components/ui';
import { HighlightSwatches, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { VaultSlip } from '@/lib/db/items';
import { citation, voiceOf } from '@/lib/vault';

import { copyText, deleteSlip, toggleFavorite } from './slip-actions';

type Props = { slip: VaultSlip; onEdit: (slip: VaultSlip) => void };

/** One highlight. Tapping the passage opens its article. No state of its own: the list reuses cards. */
export const SlipCard = memo(function SlipCard({ slip, onEdit }: Props) {
  const theme = useTheme();
  const { item, highlight } = slip;
  const inked = new Date(highlight.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  return (
    <View style={[styles.card, { backgroundColor: theme.backgroundElement, borderLeftColor: HighlightSwatches[highlight.color] }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityHint="Opens the article"
        onPress={() => router.push({ pathname: '/article/[id]', params: { id: item.id } })}
        style={({ pressed }) => [styles.body, pressed && { opacity: 0.6 }]}>
        <ThemedText type="caption" themeColor="textSecondary">
          Inked {inked} · {highlight.color}
        </ThemedText>
        <ThemedText type="serif" style={styles.quote}>
          “{highlight.text}”
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary" numberOfLines={2}>
          — {voiceOf(item)}, <ThemedText type="small" themeColor="textSecondary" style={styles.italic}>{item.title}</ThemedText>
        </ThemedText>
        {highlight.note ? <ThemedText type="small">✎ {highlight.note}</ThemedText> : null}
        {item.tags.length ? (
          <ThemedText type="caption" themeColor="accent">
            {item.tags.slice(0, 4).map((t) => `#${t}`).join('  ')}
          </ThemedText>
        ) : null}
      </Pressable>
      <View style={[styles.actions, { borderTopColor: theme.border }]}>
        <Action icon="copy-outline" label="Copy" onPress={() => void copyText(highlight.text, 'Passage copied')} />
        <Action icon="chatbox-ellipses-outline" label="Cite" hint="Copies the passage with its author and title" onPress={() => void copyText(citation(slip), 'Citation copied')} />
        <Action icon="create-outline" label={highlight.note ? 'Edit' : 'Note'} hint="Edit the note and ink" onPress={() => onEdit(slip)} />
        <View style={styles.push} />
        <Action
          icon={item.favorited ? 'star' : 'star-outline'}
          name={item.favorited ? 'Remove article from Favorites' : 'Add article to Favorites'}
          color={item.favorited ? theme.accent : undefined}
          onPress={() => void toggleFavorite(slip)}
        />
        <Action icon="trash-outline" name="Delete highlight" onPress={() => void deleteSlip(slip)} />
      </View>
    </View>
  );
});

type ActionProps = { icon: IconName; hint?: string; color?: string; onPress: () => void } & ({ label: string; name?: never } | { label?: never; name: string });

/** A 44pt button: an icon with a visible `label`, or an icon alone that is read out as `name`. */
function Action({ icon, label, name, hint, color, onPress }: ActionProps) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label ?? name}
      accessibilityHint={hint}
      onPress={onPress}
      style={({ pressed }) => [styles.action, pressed && { opacity: 0.5 }]}>
      <Ionicons name={icon} size={18} color={color ?? theme.textSecondary} />
      {label ? (
        <ThemedText type="caption" themeColor="textSecondary">
          {label}
        </ThemedText>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { marginHorizontal: Spacing.three, marginBottom: Spacing.three, borderRadius: Radius.lg, borderLeftWidth: 4 },
  body: { padding: Spacing.three, gap: Spacing.two },
  quote: { fontWeight: '400', lineHeight: 26 },
  italic: { fontStyle: 'italic' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', paddingHorizontal: Spacing.two, borderTopWidth: StyleSheet.hairlineWidth },
  action: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.one, minWidth: 44, minHeight: 44, paddingHorizontal: Spacing.two },
  push: { flexGrow: 1 },
});
