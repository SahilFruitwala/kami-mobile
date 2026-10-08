import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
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

import { ThemedText } from '@/components/themed-text';
import { Button, Chip, ChipRow, Empty, Field, IconButton, Sheet } from '@/components/ui';
import {
  Fonts,
  HighlightColors,
  HighlightSwatches,
  MaxContentWidth,
  Papers,
  Spacing,
  paperTheme,
  type HighlightColor,
  type PaperTone,
} from '@/constants/theme';
import { useFolders, useItem, useSavedProgress } from '@/hooks/use-library';
import { ThemeOverride } from '@/hooks/use-theme';
import { API_URL, authHeaders } from '@/lib/api/client';
import type { Highlight } from '@/lib/api/types';
import { setProgress } from '@/lib/db/items';
import { blockText, htmlToBlocks, type Block } from '@/lib/html-blocks';
import { findQuote, runs, sentenceRanges, trimRange, type Range } from '@/lib/highlights';
import {
  addHighlight,
  addTag,
  fetchBody,
  removeHighlight,
  removeItems,
  removeTag,
  setArchived,
  setFavorited,
  setFolder,
  setNote as setItemNote,
  updateHighlight,
} from '@/lib/library-actions';
import { usePrefs } from '@/lib/prefs';

/** A sentence range inside one block: `anchor` is where the long-press started, `focus` the last tap. */
type Selection = { block: number; anchor: number; focus: number };
type Mark = { h: Highlight; r: Range };

const hasText = (b: Block) => b.type !== 'image' && b.type !== 'hr';
const sentencesOf = (b: Block) => (b.type === 'heading' || b.type === 'code' ? [{ start: 0, end: blockText(b).length }] : sentenceRanges(blockText(b)));

/** Resolve an image URL: the app's own proxy paths need the API origin and a token; the rest are relative to the article. */
function imageSource(src: string, articleUrl: string, headers: Record<string, string>) {
  if (/^https?:\/\//i.test(src)) return { uri: src, headers: src.startsWith(API_URL) ? headers : undefined };
  if (src.startsWith('/api/')) return { uri: `${API_URL}${src}`, headers };
  try {
    return { uri: new URL(src, articleUrl).href };
  } catch {
    return { uri: src };
  }
}

export default function ReaderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: item } = useItem(id);
  const { data: savedProgress } = useSavedProgress(id);
  const { data: folders } = useFolders();
  const prefs = usePrefs((s) => s.prefs);
  const { setPrefs } = usePrefs.getState();
  const insets = useSafeAreaInsets();

  const paper = Papers[prefs.paper];
  const theme = useMemo(() => paperTheme(prefs.paper), [prefs.paper]);
  const blocks = useMemo(() => htmlToBlocks(item?.contentHtml ?? ''), [item?.contentHtml]);

  // Highlights are saved as quotes; find each in the first block that contains it.
  const marksByBlock = useMemo(() => {
    const map = new Map<number, Mark[]>();
    for (const h of item?.highlights ?? []) {
      for (let i = 0; i < blocks.length; i++) {
        const r = hasText(blocks[i]) ? findQuote(blockText(blocks[i]), h.text) : null;
        if (r) {
          map.set(i, [...(map.get(i) ?? []), { h, r }]);
          break;
        }
      }
    }
    return map;
  }, [item?.highlights, blocks]);

  const [type, setType] = useState(false);
  const [details, setDetails] = useState(false);
  const [sel, setSel] = useState<Selection | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [noteOpen, setNoteOpen] = useState(false);
  const [articleNote, setArticleNote] = useState('');
  const [newTag, setNewTag] = useState('');
  const [speaking, setSpeaking] = useState(false);
  const [panelH, setPanelH] = useState(0);
  const [readFraction, setReadFraction] = useState(0);
  const [headers, setHeaders] = useState<Record<string, string>>({});
  const [fetchState, setFetchState] = useState<'idle' | 'loading' | 'failed'>('idle');
  const [fetchError, setFetchError] = useState<string | null>(null);

  const scroll = useRef<ScrollView>(null);
  const restored = useRef(false);
  const lastSaved = useRef(0);
  const scrollY = useRef(0);
  const viewportH = useRef(0);
  const columnY = useRef(0);
  const blockLayout = useRef<Record<number, { y: number; h: number }>>({});
  const fetched = useRef(false);

  useEffect(() => () => void Speech.stop(), []);
  useEffect(() => {
    void authHeaders().then(setHeaders);
  }, []);

  // A link saved while offline has no body yet: fetch it once when opened.
  const missingBody = item != null && !item.contentHtml;
  useEffect(() => {
    if (!missingBody || fetched.current) return;
    fetched.current = true;
    setFetchState('loading');
    void fetchBody(id).then((err) => {
      setFetchError(err);
      setFetchState(err ? 'failed' : 'idle');
    });
  }, [missingBody, id]);

  const current = editing ? (item?.highlights.find((h) => h.id === editing) ?? null) : null;
  const currentBlock = current ? ([...marksByBlock].find(([, ms]) => ms.some((m) => m.h.id === current.id))?.[0] ?? null) : null;
  const panelOpen = sel != null || current != null;
  const activeBlock = sel?.block ?? currentBlock ?? undefined;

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

  if (item === undefined || savedProgress === undefined) {
    return (
      <SafeAreaView style={[styles.flex, { backgroundColor: paper.bg }]}>
        <Empty icon="hourglass-outline" title="Opening…" />
      </SafeAreaView>
    );
  }

  if (item === null) {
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
      setReadFraction(p);
      void setProgress(item.id, p);
    }
  };

  const toggleSpeak = () => {
    if (speaking) {
      Speech.stop();
      return setSpeaking(false);
    }
    setSpeaking(true);
    Speech.speak(blocks.filter(hasText).map(blockText).join('\n\n'), {
      rate: prefs.ttsRate,
      onDone: () => setSpeaking(false),
      onStopped: () => setSpeaking(false),
      onError: () => setSpeaking(false),
    });
  };

  /** Selected character range (whitespace trimmed) for the current sentence selection. */
  const selRange = (s: Selection): Range => {
    const b = blocks[s.block];
    const sentences = sentencesOf(b);
    const a = sentences[Math.min(s.anchor, s.focus)];
    const z = sentences[Math.max(s.anchor, s.focus)];
    return trimRange(blockText(b), { start: a.start, end: z.end });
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
    setNote(h.note);
    setNoteOpen(!!h.note);
    setEditing(h.id);
  };

  const selectParagraph = () => {
    if (!sel) return;
    setSel({ block: sel.block, anchor: 0, focus: sentencesOf(blocks[sel.block]).length - 1 });
  };

  const applyColor = (color: HighlightColor) => {
    if (current) {
      void updateHighlight(item.id, current.id, { color, note: note.trim() });
      return closePanel();
    }
    if (!sel) return;
    const r = selRange(sel);
    const text = blockText(blocks[sel.block]).slice(r.start, r.end);
    if (!text.trim()) return closePanel();
    void addHighlight(item.id, text, color, note.trim());
    closePanel();
  };

  const panelText = current ? current.text : sel ? blockText(blocks[sel.block]).slice(selRange(sel).start, selRange(sel).end) : '';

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
          void removeItems([item.id]);
        },
      },
    ]);

  const fontFamily = prefs.serif ? Fonts.serif : Fonts.sans;
  const selectedTint = paper.accent + '38';

  const renderText = (b: Block, i: number, size: number, extra: object) => {
    const text = blockText(b);
    const sentences = sentencesOf(b);
    const marks = marksByBlock.get(i) ?? [];
    const pieces = runs(text, sentences, marks.map((m) => m.r));
    const chosen = sel?.block === i ? selRange(sel) : null;

    return (
      <Text style={{ color: paper.text, fontSize: size, ...extra }}>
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
                backgroundColor: selected ? selectedTint : mark ? HighlightColors[mark.h.color] : undefined,
                textDecorationLine: selected || mark?.h.id === editing ? 'underline' : 'none',
                textDecorationColor: paper.accent,
              }}>
              {text.slice(p.start, p.end)}
            </Text>
          );
        })}
      </Text>
    );
  };

  const renderBlock = (b: Block, i: number) => {
    const size = prefs.fontSize;
    const body = { fontFamily, lineHeight: size * prefs.lineHeight };
    const notes = (marksByBlock.get(i) ?? []).filter((m) => m.h.note).sort((a, z) => a.r.start - z.r.start);

    let content: React.ReactNode;
    switch (b.type) {
      case 'heading': {
        const hs = size + (b.level <= 2 ? 4 : 2);
        content = renderText(b, i, hs, { fontFamily: Fonts.serif, fontWeight: '700', lineHeight: hs * 1.3 });
        break;
      }
      case 'quote':
        content = (
          <View style={[styles.quoteBar, { borderLeftColor: paper.border }]}>
            {renderText(b, i, size, { ...body, fontStyle: 'italic' })}
          </View>
        );
        break;
      case 'li':
        content = (
          <View style={styles.liRow}>
            <Text style={{ color: paper.muted, fontSize: size, lineHeight: body.lineHeight, minWidth: 22 }}>{b.marker}</Text>
            <View style={styles.flex}>{renderText(b, i, size, body)}</View>
          </View>
        );
        break;
      case 'code':
        content = (
          <ScrollView horizontal style={[styles.code, { backgroundColor: paper.element }]}>
            <Text selectable style={{ color: paper.text, fontFamily: Fonts.mono, fontSize: size - 3 }}>
              {b.text}
            </Text>
          </ScrollView>
        );
        break;
      case 'image':
        content = (
          <Image
            source={imageSource(b.src, item.url, headers)}
            accessibilityLabel={b.alt || undefined}
            contentFit="contain"
            style={styles.image}
            transition={150}
          />
        );
        break;
      case 'hr':
        content = <View style={[styles.hr, { backgroundColor: paper.border }]} />;
        break;
      default:
        content = renderText(b, i, size, body);
    }

    return (
      <View key={i} onLayout={(e) => (blockLayout.current[i] = { y: e.nativeEvent.layout.y, h: e.nativeEvent.layout.height })}>
        {content}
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
              <IconButton name={item.favorited ? 'heart' : 'heart-outline'} label="Favorite" color={item.favorited ? '#C0502D' : paper.text} onPress={() => void setFavorited([item.id], !item.favorited)} />
              <IconButton name={item.archived ? 'arrow-undo-outline' : 'archive-outline'} label={item.archived ? 'Move to inbox' : 'Archive'} color={paper.text} onPress={() => void setArchived([item.id], !item.archived)} />
              <IconButton name="text-outline" label="Typography" color={paper.text} onPress={() => setType(true)} />
              <IconButton
                name="ellipsis-horizontal"
                label="Details"
                color={paper.text}
                onPress={() => {
                  setArticleNote(item.note);
                  setNewTag('');
                  setDetails(true);
                }}
              />
            </View>
          </View>

          <ScrollView
            ref={scroll}
            onScroll={onScroll}
            scrollEventThrottle={64}
            keyboardShouldPersistTaps="handled"
            onLayout={(e) => (viewportH.current = e.nativeEvent.layout.height)}
            onContentSizeChange={(_, h) => {
              if (!restored.current && prefs.resume && savedProgress > 0 && savedProgress < 1 && h > viewportH.current) {
                restored.current = true;
                scroll.current?.scrollTo({ y: savedProgress * (h - viewportH.current), animated: false });
              }
            }}
            contentContainerStyle={[styles.content, { paddingBottom: (panelOpen ? panelH : 0) + Spacing.six }]}>
            <View style={styles.column} onLayout={(e) => (columnY.current = e.nativeEvent.layout.y)}>
              <Pressable onPress={() => WebBrowser.openBrowserAsync(item.url)} accessibilityRole="link">
                <ThemedText type="caption" style={{ color: paper.muted }}>
                  {item.siteName}
                  {item.author ? ` · ${item.author}` : ''}
                  {item.readingMinutes ? ` · ${item.readingMinutes} min` : ''}
                </ThemedText>
              </Pressable>
              <ThemedText selectable style={{ color: paper.text, fontFamily: Fonts.serif, fontSize: prefs.fontSize + 12, lineHeight: (prefs.fontSize + 12) * 1.2, fontWeight: '700' }}>
                {item.title}
              </ThemedText>

              {missingBody ? (
                <View style={styles.status}>
                  <ThemedText style={{ color: paper.muted }}>
                    {fetchState === 'failed'
                      ? `Could not fetch the full text${fetchError ? `: ${fetchError}` : '.'}`
                      : 'Fetching the full text…'}
                  </ThemedText>
                  {fetchState === 'failed' ? (
                    <Button
                      label="Try again"
                      kind="plain"
                      onPress={() => {
                        setFetchState('loading');
                        void fetchBody(id).then((err) => {
                          setFetchError(err);
                          setFetchState(err ? 'failed' : 'idle');
                        });
                      }}
                    />
                  ) : null}
                </View>
              ) : blocks.length === 0 ? (
                <ThemedText style={{ color: paper.muted }}>There is no readable text in this article.</ThemedText>
              ) : (
                blocks.map(renderBlock)
              )}

              <Button label="Open original" kind="plain" onPress={() => WebBrowser.openBrowserAsync(item.url)} />
            </View>
          </ScrollView>

          {panelOpen ? null : (
            <View style={[styles.progress, { backgroundColor: paper.muted + '33', marginBottom: insets.bottom }]}>
              <View style={{ height: 2, width: `${readFraction * 100}%`, backgroundColor: paper.accent }} />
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
                    style={[styles.swatch, { backgroundColor: HighlightSwatches[c], borderColor: current?.color === c ? paper.text : paper.border }]}
                  />
                ))}
                <View style={styles.spacer} />
                <IconButton name={noteOpen ? 'create' : 'create-outline'} label="Add note" color={paper.text} onPress={() => setNoteOpen((v) => !v)} />
                <IconButton name="copy-outline" label="Copy" color={paper.text} onPress={copy} />
                {current ? (
                  <IconButton
                    name="trash-outline"
                    label="Remove highlight"
                    color={theme.danger}
                    onPress={() => {
                      void removeHighlight(item.id, current.id);
                      closePanel();
                    }}
                  />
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
          <ChipRow>
            {item.tags.map((t) => (
              <Chip key={t} label={`#${t} ✕`} selected onPress={() => void removeTag(item.id, t)} />
            ))}
          </ChipRow>
          <Field
            placeholder="Add a tag"
            value={newTag}
            onChangeText={setNewTag}
            autoCapitalize="none"
            returnKeyType="done"
            onSubmitEditing={() => {
              void addTag(item.id, newTag.replace(/^#/, ''));
              setNewTag('');
            }}
          />
          {(folders ?? []).length ? (
            <ChipRow>
              <Chip label="No folder" selected={item.folderId === null} onPress={() => void setFolder(item.id, null)} />
              {(folders ?? []).map((f) => (
                <Chip key={f.id} label={f.name} selected={item.folderId === f.id} onPress={() => void setFolder(item.id, f.id)} />
              ))}
            </ChipRow>
          ) : null}
          <Field placeholder="Note on this article" value={articleNote} onChangeText={setArticleNote} multiline />
          <Button
            label="Save note"
            onPress={() => {
              if (articleNote !== item.note) void setItemNote(item.id, articleNote.trim());
              setDetails(false);
            }}
          />
          <Button
            label="Delete article"
            kind="danger"
            onPress={() => {
              setDetails(false);
              confirmDelete();
            }}
          />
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
  quoteBar: { borderLeftWidth: 3, paddingLeft: Spacing.three },
  liRow: { flexDirection: 'row', gap: Spacing.one, paddingLeft: Spacing.two },
  code: { borderRadius: 8, padding: Spacing.three },
  image: { width: '100%', aspectRatio: 16 / 9, borderRadius: 8 },
  hr: { height: StyleSheet.hairlineWidth, marginVertical: Spacing.two },
  status: { gap: Spacing.two, paddingVertical: Spacing.three },
});
