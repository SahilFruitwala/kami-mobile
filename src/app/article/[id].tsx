import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import * as Speech from 'expo-speech';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import Animated, { SlideInDown, SlideOutDown } from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { readMinutes } from '@/components/article-row';
import { ThemedText } from '@/components/themed-text';
import { Button, Chip, Empty, Field, IconButton, Sheet } from '@/components/ui';
import {
  Fonts,
  HighlightColors,
  MaxContentWidth,
  Papers,
  Spacing,
  paperTheme,
  type HighlightColor,
  type PaperTone,
} from '@/constants/theme';
import { ThemeOverride } from '@/hooks/use-theme';
import { highlightRange, runs, sentenceRanges, trimRange, type Range } from '@/lib/highlights';
import { useStore } from '@/lib/store';
import type { Highlight } from '@/lib/types';

/** A sentence range inside one paragraph: `anchor` is where the long-press started, `focus` the last tap. */
type Selection = { block: number; anchor: number; focus: number };

const blockText = (raw: string) => (raw.startsWith('# ') ? raw.slice(2) : raw);
const blockSentences = (raw: string) => (raw.startsWith('# ') ? [{ start: 0, end: raw.length - 2 }] : sentenceRanges(raw));

export default function ReaderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const article = useStore((s) => s.articles.find((a) => a.id === id));
  const allHighlights = useStore((s) => s.highlights);
  const prefs = useStore((s) => s.prefs);
  const { patchArticle, deleteArticle, addHighlight, patchHighlight, deleteHighlight, setPrefs } = useStore.getState();
  const insets = useSafeAreaInsets();

  const highlights = useMemo(() => allHighlights.filter((h) => h.articleId === id), [allHighlights, id]);
  const paper = Papers[prefs.paper];
  const theme = useMemo(() => paperTheme(prefs.paper), [prefs.paper]);

  const [type, setType] = useState(false);
  const [details, setDetails] = useState(false);
  const [sel, setSel] = useState<Selection | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [noteOpen, setNoteOpen] = useState(false);
  const [articleNote, setArticleNote] = useState('');
  const [tags, setTags] = useState('');
  const [speaking, setSpeaking] = useState(false);
  const [panelH, setPanelH] = useState(0);

  const scroll = useRef<ScrollView>(null);
  const restored = useRef(false);
  const lastSaved = useRef(0);
  const scrollY = useRef(0);
  const viewportH = useRef(0);
  const columnY = useRef(0);
  const blockLayout = useRef<Record<number, { y: number; h: number }>>({});

  useEffect(() => () => void Speech.stop(), []);

  const current = editing ? highlights.find((h) => h.id === editing) : undefined;
  const panelOpen = sel != null || current != null;
  const activeBlock = sel?.block ?? current?.block;

  // Keep the paragraph being highlighted above the panel.
  useEffect(() => {
    if (activeBlock == null || !panelH) return;
    const b = blockLayout.current[activeBlock];
    if (!b) return;
    const top = columnY.current + b.y;
    const visibleBottom = scrollY.current + viewportH.current - panelH;
    if (top + b.h > visibleBottom) {
      scroll.current?.scrollTo({ y: Math.max(top - Spacing.five, top + b.h - (viewportH.current - panelH) + Spacing.three), animated: true });
    }
  }, [activeBlock, panelH]);

  if (!article) {
    return (
      <SafeAreaView style={[styles.flex, { backgroundColor: paper.bg }]}>
        <Empty icon="alert-circle-outline" title="Article not found" hint="It may have been deleted." />
        <Button label="Back" kind="plain" onPress={() => router.back()} style={{ margin: Spacing.three }} />
      </SafeAreaView>
    );
  }

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    scrollY.current = contentOffset.y;
    const max = contentSize.height - layoutMeasurement.height;
    if (max <= 0) return;
    const p = Math.min(1, Math.max(0, contentOffset.y / max));
    if (Math.abs(p - lastSaved.current) > 0.02 || p === 1) {
      lastSaved.current = p;
      patchArticle(article.id, { progress: p });
    }
  };

  const toggleSpeak = () => {
    if (speaking) {
      Speech.stop();
      return setSpeaking(false);
    }
    setSpeaking(true);
    Speech.speak(article.blocks.map(blockText).join('\n\n'), {
      onDone: () => setSpeaking(false),
      onStopped: () => setSpeaking(false),
      onError: () => setSpeaking(false),
    });
  };

  /** Selected character range (whitespace trimmed) for the current sentence selection. */
  const selRange = (s: Selection): Range => {
    const raw = article.blocks[s.block];
    const sentences = blockSentences(raw);
    const a = sentences[Math.min(s.anchor, s.focus)];
    const b = sentences[Math.max(s.anchor, s.focus)];
    return trimRange(blockText(raw), { start: a.start, end: b.end });
  };

  const closePanel = () => {
    setSel(null);
    setEditing(null);
    setNoteOpen(false);
    setNote('');
  };

  const startSelection = (block: number, sentence: number) => {
    setEditing(null);
    setNoteOpen(false);
    setNote('');
    setSel({ block, anchor: sentence, focus: sentence });
  };

  const openHighlight = (h: Highlight) => {
    setSel(null);
    setNote(h.note ?? '');
    setNoteOpen(!!h.note);
    setEditing(h.id);
  };

  const selectParagraph = () => {
    if (!sel) return;
    setSel({ block: sel.block, anchor: 0, focus: blockSentences(article.blocks[sel.block]).length - 1 });
  };

  const applyColor = (color: HighlightColor) => {
    if (current) {
      patchHighlight(current.id, { color, note: note.trim() || undefined });
      return closePanel();
    }
    if (!sel) return;
    const r = selRange(sel);
    const text = blockText(article.blocks[sel.block]);
    if (r.end <= r.start) return closePanel();
    addHighlight({
      articleId: article.id,
      block: sel.block,
      start: r.start,
      end: r.end,
      text: text.slice(r.start, r.end),
      color,
      note: note.trim() || undefined,
    });
    closePanel();
  };

  const panelText = current
    ? (() => {
        const text = blockText(article.blocks[current.block] ?? '');
        const r = highlightRange(current, text);
        return text.slice(r.start, r.end) || current.text;
      })()
    : sel
      ? (() => {
          const r = selRange(sel);
          return blockText(article.blocks[sel.block]).slice(r.start, r.end);
        })()
      : '';

  const copy = async () => {
    await Clipboard.setStringAsync(panelText);
    closePanel();
  };

  const confirmDelete = () =>
    Alert.alert('Delete article?', 'This also removes its highlights.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          router.back();
          deleteArticle(article.id);
        },
      },
    ]);

  const fontFamily = prefs.serif ? Fonts.serif : Fonts.sans;
  const selectedTint = paper.accent + '38';

  const renderBlock = (raw: string, i: number) => {
    const heading = raw.startsWith('# ');
    const text = blockText(raw);
    const sentences = blockSentences(raw);
    const marks = highlights.filter((h) => h.block === i).map((h) => ({ h, r: highlightRange(h, text) }));
    const pieces = runs(text, sentences, marks.map((m) => m.r));
    const chosen = sel?.block === i ? selRange(sel) : null;
    const size = heading ? prefs.fontSize + 4 : prefs.fontSize;
    const notes = marks.filter((m) => m.h.note).sort((a, b) => a.r.start - b.r.start);

    return (
      <View
        key={i}
        onLayout={(e) => (blockLayout.current[i] = { y: e.nativeEvent.layout.y, h: e.nativeEvent.layout.height })}>
        <Text
          accessibilityHint={i === 0 ? 'Long press a sentence to highlight it' : undefined}
          style={{
            color: paper.text,
            fontFamily: heading ? Fonts.serif : fontFamily,
            fontSize: size,
            lineHeight: size * (heading ? 1.3 : prefs.lineHeight),
            fontWeight: heading ? '700' : '400',
          }}>
          {pieces.map((p) => {
            const mark = marks.find((m) => p.start >= m.r.start && p.end <= m.r.end);
            const sentence = Math.max(0, sentences.findIndex((s) => p.start >= s.start && p.start < s.end));
            const selected = chosen != null && p.start >= chosen.start && p.end <= chosen.end;
            const onPress =
              sel != null
                ? () => (sel.block === i ? setSel({ ...sel, focus: sentence }) : startSelection(i, sentence))
                : mark
                  ? () => openHighlight(mark.h)
                  : Platform.OS === 'web'
                    ? () => startSelection(i, sentence) // react-native-web Text has no long press
                    : undefined;
            return (
              <Text
                key={p.start}
                suppressHighlighting
                onPress={onPress}
                onLongPress={() => (mark && sel == null ? openHighlight(mark.h) : startSelection(i, sentence))}
                style={{
                  backgroundColor: selected
                    ? selectedTint
                    : mark
                      ? HighlightColors[mark.h.color]
                      : undefined,
                  textDecorationLine: selected || mark?.h.id === editing ? 'underline' : 'none',
                  textDecorationColor: paper.accent,
                }}>
                {text.slice(p.start, p.end)}
              </Text>
            );
          })}
        </Text>
        {notes.map((m) => (
          <Pressable key={m.h.id} onPress={() => openHighlight(m.h)} accessibilityRole="button" accessibilityLabel="Edit note">
            <ThemedText type="small" style={{ color: paper.muted, marginTop: Spacing.one }}>
              ✎ {m.h.note}
            </ThemedText>
          </Pressable>
        ))}
      </View>
    );
  };

  return (
    <ThemeOverride.Provider value={theme}>
      <SafeAreaView edges={['top']} style={[styles.flex, { backgroundColor: paper.bg }]}>
        <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={styles.bar}>
            <IconButton name="chevron-back" label="Back" color={paper.text} onPress={() => router.back()} />
            <View style={styles.barRight}>
              <IconButton name={speaking ? 'stop-circle-outline' : 'headset-outline'} label={speaking ? 'Stop listening' : 'Listen'} color={paper.text} onPress={toggleSpeak} />
              <IconButton name={article.favorite ? 'heart' : 'heart-outline'} label="Favorite" color={article.favorite ? '#C0502D' : paper.text} onPress={() => patchArticle(article.id, { favorite: !article.favorite })} />
              <IconButton name={article.status === 'archive' ? 'arrow-undo-outline' : 'archive-outline'} label={article.status === 'archive' ? 'Move to inbox' : 'Archive'} color={paper.text} onPress={() => patchArticle(article.id, { status: article.status === 'archive' ? 'inbox' : 'archive' })} />
              <IconButton name="text-outline" label="Typography" color={paper.text} onPress={() => setType(true)} />
              <IconButton name="ellipsis-horizontal" label="Details" color={paper.text} onPress={() => { setArticleNote(article.note ?? ''); setTags(article.tags.join(', ')); setDetails(true); }} />
            </View>
          </View>

          <ScrollView
            ref={scroll}
            onScroll={onScroll}
            scrollEventThrottle={64}
            onLayout={(e) => (viewportH.current = e.nativeEvent.layout.height)}
            onContentSizeChange={(_, h) => {
              if (!restored.current && article.progress > 0 && article.progress < 1) {
                restored.current = true;
                scroll.current?.scrollTo({ y: article.progress * h, animated: false });
              }
            }}
            contentContainerStyle={[styles.content, { paddingBottom: (panelOpen ? panelH : 0) + Spacing.six }]}>
            <View style={styles.column} onLayout={(e) => (columnY.current = e.nativeEvent.layout.y)}>
              <Pressable onPress={() => WebBrowser.openBrowserAsync(article.url)} accessibilityRole="link">
                <ThemedText type="caption" style={{ color: paper.muted }}>
                  {article.site}
                  {article.author ? ` · ${article.author}` : ''} · {readMinutes(article)} min
                </ThemedText>
              </Pressable>
              <ThemedText style={{ color: paper.text, fontFamily: Fonts.serif, fontSize: prefs.fontSize + 12, lineHeight: (prefs.fontSize + 12) * 1.2, fontWeight: '700' }}>
                {article.title}
              </ThemedText>
              {article.blocks.map(renderBlock)}
              <Button label="Open original" kind="plain" onPress={() => WebBrowser.openBrowserAsync(article.url)} />
            </View>
          </ScrollView>

          {panelOpen ? null : (
            <View style={[styles.progress, { backgroundColor: paper.muted + '33', marginBottom: insets.bottom }]}>
              <View style={{ height: 2, width: `${article.progress * 100}%`, backgroundColor: paper.accent }} />
            </View>
          )}

          {panelOpen ? (
            <Animated.View
              entering={SlideInDown.duration(220)}
              exiting={SlideOutDown.duration(160)}
              onLayout={(e) => setPanelH(e.nativeEvent.layout.height)}
              style={[styles.panel, { backgroundColor: paper.element, borderTopColor: paper.border, paddingBottom: insets.bottom + Spacing.three }]}>
              <View style={styles.panelHead}>
                <ThemedText type="smallBold" style={{ color: paper.text }}>
                  {current ? 'Highlight' : 'Tap more sentences to extend'}
                </ThemedText>
                <IconButton name="close" label="Cancel" color={paper.muted} onPress={closePanel} />
              </View>
              <ThemedText numberOfLines={2} style={[styles.quote, { color: paper.muted, fontFamily: Fonts.serif }]}>
                “{panelText}”
              </ThemedText>
              <View style={styles.rowWrap}>
                {(Object.keys(HighlightColors) as HighlightColor[]).map((c) => (
                  <Pressable
                    key={c}
                    accessibilityRole="button"
                    accessibilityLabel={`Highlight ${c}`}
                    accessibilityState={{ selected: current?.color === c }}
                    onPress={() => applyColor(c)}
                    style={[styles.swatch, { backgroundColor: HighlightColors[c], borderColor: current?.color === c ? paper.text : paper.border }]}
                  />
                ))}
                <View style={styles.spacer} />
                <IconButton name={noteOpen ? 'create' : 'create-outline'} label="Add note" color={paper.text} onPress={() => setNoteOpen((v) => !v)} />
                <IconButton name="copy-outline" label="Copy" color={paper.text} onPress={copy} />
                {current ? (
                  <IconButton name="trash-outline" label="Remove highlight" color="#C0392B" onPress={() => { deleteHighlight(current.id); closePanel(); }} />
                ) : (
                  <IconButton name="reorder-four-outline" label="Select whole paragraph" color={paper.text} onPress={selectParagraph} />
                )}
              </View>
              {noteOpen ? (
                <View style={styles.noteRow}>
                  <Field placeholder="Add a note (optional)" value={note} onChangeText={setNote} multiline autoFocus={!current?.note} style={styles.flex} />
                  {current ? <Button label="Save" onPress={() => applyColor(current.color)} /> : null}
                </View>
              ) : null}
            </Animated.View>
          ) : null}
        </KeyboardAvoidingView>

        <Sheet visible={type} onClose={() => setType(false)} title="Typography">
          <View style={styles.rowWrap}>
            <Chip label="Serif" selected={prefs.serif} onPress={() => setPrefs({ serif: true })} />
            <Chip label="Sans" selected={!prefs.serif} onPress={() => setPrefs({ serif: false })} />
          </View>
          <View style={styles.rowWrap}>
            <Chip label="A−" onPress={() => setPrefs({ fontSize: Math.max(14, prefs.fontSize - 1) })} />
            <ThemedText>{prefs.fontSize}pt</ThemedText>
            <Chip label="A+" onPress={() => setPrefs({ fontSize: Math.min(30, prefs.fontSize + 1) })} />
            <Chip label="Tight" selected={prefs.lineHeight === 1.4} onPress={() => setPrefs({ lineHeight: 1.4 })} />
            <Chip label="Roomy" selected={prefs.lineHeight === 1.8} onPress={() => setPrefs({ lineHeight: 1.8 })} />
          </View>
          <View style={styles.rowWrap}>
            {(Object.keys(Papers) as PaperTone[]).map((p) => (
              <Chip key={p} label={p[0].toUpperCase() + p.slice(1)} selected={prefs.paper === p} onPress={() => setPrefs({ paper: p })} />
            ))}
          </View>
        </Sheet>

        <Sheet visible={details} onClose={() => setDetails(false)} title="Details">
          <Field placeholder="Tags, comma separated" value={tags} onChangeText={setTags} />
          <Field placeholder="Folder" defaultValue={article.folder} onEndEditing={(e) => patchArticle(article.id, { folder: e.nativeEvent.text.trim() || undefined })} />
          <Field placeholder="Note on this article" value={articleNote} onChangeText={setArticleNote} multiline />
          <Button
            label="Save"
            onPress={() => {
              patchArticle(article.id, {
                tags: [...new Set(tags.split(',').map((t) => t.trim().replace(/^#/, '')).filter(Boolean))],
                note: articleNote.trim() || undefined,
              });
              setDetails(false);
            }}
          />
          <Button label="Delete article" kind="danger" onPress={() => { setDetails(false); confirmDelete(); }} />
        </Sheet>
      </SafeAreaView>
    </ThemeOverride.Provider>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: Spacing.two },
  barRight: { flexDirection: 'row', alignItems: 'center' },
  content: { paddingHorizontal: Spacing.four, alignItems: 'center' },
  column: { width: '100%', maxWidth: MaxContentWidth, gap: Spacing.three },
  progress: { height: 2 },
  rowWrap: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.two },
  spacer: { flex: 1 },
  swatch: { width: 34, height: 34, borderRadius: 17, borderWidth: 2 },
  panel: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.two,
    gap: Spacing.two,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
  },
  panelHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  quote: { fontSize: 15, lineHeight: 21, fontStyle: 'italic' },
  noteRow: { flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.two },
});
