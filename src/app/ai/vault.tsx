import { useMutation } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, Share, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Empty, NeedsAccount } from '@/components/ui';
import { MaxContentWidth, Radius, Spacing, Type } from '@/constants/theme';
import { useAiStatus } from '@/hooks/use-ai';
import { useDbQuery } from '@/hooks/use-library';
import { useTheme } from '@/hooks/use-theme';
import { aiApi, type VaultFlashcard, type VaultSlipInput, type VaultThemes } from '@/lib/api/ai';
import { describeError } from '@/lib/api/errors';
import { listAllHighlights, type VaultHighlight } from '@/lib/db/items';
import { serverReady } from '@/lib/server-ready';

/** Most slips sent for themes; the server makes flashcards from the first 40. */
const MAX_SLIPS = 150;

const toInput = (h: VaultHighlight): VaultSlipInput => ({
  id: h.id,
  text: h.text.slice(0, 1500),
  note: h.note.slice(0, 1000),
  title: h.itemTitle.slice(0, 300),
  author: '',
});

/** Filter the vault the same way the Vault tab does (`ink`, `q` params). */
function vaultFilter(all: VaultHighlight[], ink?: string, query?: string) {
  const q = query?.trim().toLowerCase() ?? '';
  return all.filter((h) => (!ink || h.color === ink) && (!q || `${h.text} ${h.note} ${h.itemTitle}`.toLowerCase().includes(q)));
}

type Result = { kind: 'themes'; data: VaultThemes } | { kind: 'cards'; cards: VaultFlashcard[] } | null;

/** AI over the highlights in view (web `VaultAi`): the themes running through them, or flashcards. */
export default function VaultPatternsScreen() {
  const theme = useTheme();
  const ai = useAiStatus();
  const { ink, q } = useLocalSearchParams<{ ink?: string; q?: string }>();
  const { data } = useDbQuery(listAllHighlights, []);
  const slips = useMemo(() => vaultFilter(data ?? [], ink, q).slice(0, MAX_SLIPS), [data, ink, q]);
  const byId = useMemo(() => new Map(slips.map((s) => [s.id, s])), [slips]);
  const [result, setResult] = useState<Result>(null);

  const themes = useMutation({
    mutationFn: () => aiApi.vaultThemes(slips.map(toInput)),
    onSuccess: (d) => setResult({ kind: 'themes', data: d }),
    onError: (e) => Alert.alert('Could not find themes', describeError(e)),
  });
  const cards = useMutation({
    mutationFn: () => aiApi.vaultFlashcards(slips.map(toInput)),
    onSuccess: (d) => setResult({ kind: 'cards', cards: d.cards }),
    onError: (e) => Alert.alert('Could not make flashcards', describeError(e)),
  });
  const busy = themes.isPending || cards.isPending;

  if (!serverReady) return <NeedsAccount what="AI features" />;
  if (!ai.enabled) return <Empty icon="sparkles-outline" title="AI isn't set up" hint="This KAMI server has no AI provider key." />;

  return (
    <ScrollView style={{ backgroundColor: theme.background }} contentContainerStyle={styles.page}>
      <ThemedText type="serif" themeColor="textSoft" style={styles.lede}>
        {slips.length} highlight{slips.length === 1 ? '' : 's'} in view{ink || q ? ' (filtered)' : ''}. Find the themes running through them, or turn them into flashcards.
      </ThemedText>
      <View style={styles.buttons}>
        <Button
          label={themes.isPending ? 'Finding themes…' : 'Find themes'}
          icon="sparkles"
          disabled={busy || slips.length < 3}
          onPress={() => themes.mutate()}
          style={styles.flex}
        />
        <Button
          label={cards.isPending ? 'Making cards…' : 'Flashcards'}
          icon="layers-outline"
          kind="plain"
          disabled={busy || !slips.length}
          onPress={() => cards.mutate()}
          style={styles.flex}
        />
      </View>
      {slips.length < 3 ? (
        <ThemedText type="caption" themeColor="textSecondary">
          Themes need at least three highlights.
        </ThemedText>
      ) : null}
      {result?.kind === 'themes' ? <ThemesView data={result.data} byId={byId} /> : null}
      {result?.kind === 'cards' ? <CardsView cards={result.cards} byId={byId} /> : null}
    </ScrollView>
  );
}

function Quote({ slip }: { slip: VaultHighlight | undefined }) {
  const theme = useTheme();
  if (!slip) return null;
  return (
    <Pressable accessibilityRole="link" onPress={() => router.push({ pathname: '/article/[id]', params: { id: slip.itemId } })} style={[styles.quote, { borderLeftColor: theme.border }]}>
      <ThemedText type="small" themeColor="textSoft" numberOfLines={3} style={styles.quoteText}>
        “{slip.text}”
      </ThemedText>
      <ThemedText type="caption" themeColor="textSecondary" numberOfLines={1}>
        {slip.itemTitle}
      </ThemedText>
    </Pressable>
  );
}

function ThemesView({ data, byId }: { data: VaultThemes; byId: Map<string, VaultHighlight> }) {
  const theme = useTheme();
  return (
    <View style={styles.results}>
      {data.themes.map((t) => (
        <View key={t.title} style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <ThemedText type="heading">{t.title}</ThemedText>
          <ThemedText type="serif" themeColor="textSoft" style={styles.body}>
            {t.insight}
          </ThemedText>
          {t.slipIds.slice(0, 3).map((id) => (
            <Quote key={id} slip={byId.get(id)} />
          ))}
        </View>
      ))}
      {data.connections.length ? (
        <View style={styles.section}>
          <ThemedText type="label" themeColor="textSecondary">
            Connections
          </ThemedText>
          {data.connections.map((c, i) => (
            <View key={i} style={styles.connection}>
              <ThemedText type="serif" style={styles.body}>
                {c.insight}
              </ThemedText>
              {c.slipIds.slice(0, 3).map((id) => (
                <Quote key={id} slip={byId.get(id)} />
              ))}
            </View>
          ))}
        </View>
      ) : null}
      {data.questions.length ? (
        <View style={styles.section}>
          <ThemedText type="label" themeColor="textSecondary">
            Questions to sit with
          </ThemedText>
          {data.questions.map((q) => (
            <ThemedText key={q} type="serif" themeColor="textSoft" style={styles.body}>
              · {q}
            </ThemedText>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function CardsView({ cards, byId }: { cards: VaultFlashcard[]; byId: Map<string, VaultHighlight> }) {
  const theme = useTheme();
  const [shown, setShown] = useState<Set<number>>(() => new Set());
  if (!cards.length) {
    return (
      <ThemedText type="serif" themeColor="textSecondary">
        These highlights didn&apos;t yield any cards.
      </ThemedText>
    );
  }

  const exportCsv = () => {
    // Anki imports "front,back" CSV; the source goes in a third column.
    const esc = (v: string) => `"${v.replaceAll('"', '""')}"`;
    void Share.share({ message: cards.map((c) => [c.front, c.back, byId.get(c.slipId)?.itemTitle ?? ''].map(esc).join(',')).join('\n') });
  };
  const exportMarkdown = () =>
    void Share.share({
      message: `# Flashcards\n\n${cards.map((c) => `**Q:** ${c.front}\n\n**A:** ${c.back}${byId.get(c.slipId) ? `\n\n*${byId.get(c.slipId)!.itemTitle}*` : ''}`).join('\n\n---\n\n')}\n`,
    });

  return (
    <View style={styles.results}>
      <View style={styles.cardsHead}>
        <ThemedText type="caption" themeColor="textSecondary" style={styles.flex}>
          {cards.length} card{cards.length === 1 ? '' : 's'} · tap a card to reveal the answer
        </ThemedText>
        <Button label="CSV" kind="plain" onPress={exportCsv} />
        <Button label="MD" kind="plain" onPress={exportMarkdown} />
      </View>
      {cards.map((card, i) => {
        const open = shown.has(i);
        return (
          <Pressable
            key={i}
            accessibilityRole="button"
            accessibilityState={{ expanded: open }}
            onPress={() =>
              setShown((s) => {
                const next = new Set(s);
                if (next.has(i)) next.delete(i);
                else next.add(i);
                return next;
              })
            }
            style={[styles.card, { backgroundColor: theme.surface, borderColor: open ? theme.text : theme.border }]}>
            <ThemedText type="serif" style={styles.body}>
              {card.front}
            </ThemedText>
            {open ? (
              <ThemedText type="serif" themeColor="textSoft" style={[styles.body, styles.answer, { borderTopColor: theme.border }]}>
                {card.back}
              </ThemedText>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  page: { padding: Spacing.three, gap: Spacing.three, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center' },
  lede: { fontFamily: Type.display },
  buttons: { flexDirection: 'row', gap: Spacing.two },
  results: { gap: Spacing.three, marginTop: Spacing.two },
  card: { borderWidth: 1, borderRadius: Radius.card, padding: Spacing.three, gap: Spacing.two },
  body: { fontFamily: Type.display, fontSize: 16, lineHeight: 23 },
  section: { gap: Spacing.two, marginTop: Spacing.two },
  connection: { gap: Spacing.two },
  quote: { borderLeftWidth: 2, paddingLeft: Spacing.two, gap: 2 },
  quoteText: { fontFamily: Type.displayItalic },
  cardsHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  answer: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: Spacing.two },
});
