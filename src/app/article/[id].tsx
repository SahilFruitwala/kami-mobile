import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import * as Speech from 'expo-speech';
import * as WebBrowser from 'expo-web-browser';
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ComponentProps } from 'react';
import { Alert, AppState, KeyboardAvoidingView, Platform, Pressable, StyleSheet, View } from 'react-native';
import Animated, { SlideInDown, SlideOutDown } from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import ReaderBody, { type EndAction, type ReaderLook } from '@/components/reader/reader-body';
import { ThemedText } from '@/components/themed-text';
import { Button, Chip, ChipRow, Empty, Field, IconButton, Sheet } from '@/components/ui';
import { HighlightColors, HighlightSwatches, Papers, Spacing, paperLabel, paperTheme, PAPER_TONES, type HighlightColor } from '@/constants/theme';
import { useAiStatus } from '@/hooks/use-ai';
import { useFolders, useItem, useSavedProgress } from '@/hooks/use-library';
import { ThemeOverride } from '@/hooks/use-theme';
import { aiApi } from '@/lib/api/ai';
import { API_URL } from '@/lib/api/client';
import { describeError } from '@/lib/api/errors';
import { HIGHLIGHT_NOTE_MAX, type Highlight } from '@/lib/api/types';
import { setProgress } from '@/lib/db/items';
import type { LocalItem } from '@/lib/db/items';
import {
  addHighlight,
  addTag,
  fetchBody,
  removeHighlight,
  removeItems,
  removeTag,
  restoreHighlight,
  setArchived,
  setFavorited,
  setFolder,
  setNote as setItemNote,
  updateHighlight,
} from '@/lib/library-actions';
import { FONT_SIZE, READER_FONT_IDS, READER_FONTS, usePrefs } from '@/lib/prefs';
import { readerImage } from '@/lib/reader-images';

const INKS = Object.keys(HighlightColors) as HighlightColor[];
const inkLabel = (c: HighlightColor) => c[0].toUpperCase() + c.slice(1);

/** WebView options for the page: it scrolls itself, so the native view stays still. */
const DOM_PROPS = { style: { flex: 1 }, containerStyle: { flex: 1 }, bounces: false, scrollEnabled: false } as const;

/** The DOM page only re-renders (and re-sends the article over the bridge) when its inputs change. */
const ReaderPage = memo(function ReaderPage(props: Omit<ComponentProps<typeof ReaderBody>, 'dom'>) {
  // On web the page renders inline; this view is its positioned container.
  return (
    <View style={styles.flex}>
      <ReaderBody dom={DOM_PROPS} {...props} />
    </View>
  );
});

export default function ReaderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: item } = useItem(id);
  const { data: savedProgress } = useSavedProgress(id);
  const paper = Papers[usePrefs((s) => s.prefs.paper)];

  if (item === undefined || savedProgress === undefined) {
    return (
      <SafeAreaView style={[styles.flex, { backgroundColor: paper.bg }]}>
        <Empty icon="book-outline" title="Bringing it in…" />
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

  return <Reader item={item} savedProgress={savedProgress} />;
}

function Reader({ item, savedProgress }: { item: LocalItem; savedProgress: number }) {
  const { data: folders } = useFolders();
  const prefs = usePrefs((s) => s.prefs);
  const { setPrefs } = usePrefs.getState();
  const insets = useSafeAreaInsets();

  const paper = Papers[prefs.paper];
  const theme = useMemo(() => paperTheme(prefs.paper), [prefs.paper]);

  // Text selected in the page (not yet a highlight) and the highlight being edited.
  const [quote, setQuote] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [noteOpen, setNoteOpen] = useState(false);
  const [panelH, setPanelH] = useState(0);
  const [clearSel, setClearSel] = useState(0);
  const [undo, setUndo] = useState<Highlight | null>(null);

  const [typeSheet, setTypeSheet] = useState(false);
  const [details, setDetails] = useState(false);
  const [articleNote, setArticleNote] = useState('');
  const [newTag, setNewTag] = useState('');
  const [readFraction, setReadFraction] = useState(savedProgress);
  const [speaking, setSpeaking] = useState<number | null>(null);
  const [fetchState, setFetchState] = useState<'idle' | 'loading' | 'failed'>('idle');
  const [fetchError, setFetchError] = useState<string | null>(null);

  const blocks = useRef<string[]>([]);
  const firstVisible = useRef(0);
  const lastSaved = useRef(savedProgress);
  const speechRun = useRef(0);
  const fetched = useRef(false);

  const current = editing ? (item.highlights.find((h) => h.id === editing) ?? null) : null;
  const panelOpen = quote != null || current != null;

  /* ---------- body fetch for link-only saves ---------- */

  const missingBody = !item.contentHtml;
  const loadBody = useCallback(() => {
    setFetchState('loading');
    void fetchBody(item.id).then((err) => {
      setFetchError(err);
      setFetchState(err ? 'failed' : 'idle');
    });
  }, [item.id]);
  useEffect(() => {
    if (!missingBody || fetched.current) return;
    fetched.current = true;
    loadBody();
  }, [missingBody, loadBody]);

  /* ---------- read aloud (block by block, current block marked in the page) ---------- */

  const stopSpeaking = useCallback(() => {
    speechRun.current++;
    void Speech.stop();
    setSpeaking(null);
  }, []);

  const toggleSpeak = () => {
    if (speaking != null) return stopSpeaking();
    const run = ++speechRun.current;
    const rate = prefs.ttsRate;
    const voice = prefs.ttsVoice ?? undefined;
    const next = (index: number) => {
      if (run !== speechRun.current) return;
      const text = blocks.current[index];
      if (text == null) return setSpeaking(null);
      setSpeaking(index);
      Speech.speak(text, {
        rate,
        voice,
        onDone: () => next(index + 1),
        onError: () => {
          if (run === speechRun.current) setSpeaking(null);
        },
      });
    };
    next(firstVisible.current);
  };

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => s !== 'active' && stopSpeaking());
    return () => {
      sub.remove();
      stopSpeaking();
    };
  }, [stopSpeaking]);

  /* ---------- highlight panel ---------- */

  const closePanel = useCallback(() => {
    setQuote(null);
    setEditing(null);
    setNoteOpen(false);
    setNote('');
    setClearSel((n) => n + 1);
  }, []);

  const openHighlight = (h: Highlight) => {
    setQuote(null);
    setClearSel((n) => n + 1);
    setNote(h.note);
    setNoteOpen(!!h.note);
    setEditing(h.id);
  };

  const applyInk = (color: HighlightColor) => {
    if (current) {
      void updateHighlight(item.id, current.id, { color, note: note.trim() });
      return closePanel();
    }
    if (!quote) return;
    void addHighlight(item.id, quote, color, note.trim());
    setUndo(null);
    closePanel();
  };

  const saveNote = () => {
    if (current) void updateHighlight(item.id, current.id, { note: note.trim() });
    closePanel();
  };

  const remove = () => {
    if (!current) return;
    void removeHighlight(item.id, current.id);
    setUndo(current);
    closePanel();
  };

  const copy = async () => {
    await Clipboard.setStringAsync(current?.text ?? quote ?? '');
    closePanel();
  };

  /* ---------- AI ---------- */

  const ai = useAiStatus();
  const [drafting, setDrafting] = useState(false);

  // Question the selected passage in the article chat (web: select → Ask).
  const askAbout = () => {
    const passage = (current?.text ?? quote ?? '').trim().slice(0, 600);
    closePanel();
    router.push({ pathname: '/ai/article/[id]', params: { id: item.id, ask: `About this passage: “${passage}”\n\n` } });
  };

  // A first draft of a margin note for the passage, to edit before saving.
  const draftNote = async () => {
    const passage = (current?.text ?? quote ?? '').slice(0, 1500);
    if (!passage) return;
    setDrafting(true);
    try {
      const res = await aiApi.draftNote(item.id, passage);
      setNote(res.note.slice(0, HIGHLIGHT_NOTE_MAX));
      setNoteOpen(true);
    } catch (e) {
      Alert.alert('Could not draft a note', describeError(e));
    } finally {
      setDrafting(false);
    }
  };

  // Undo chip for a removed highlight fades after a few seconds.
  useEffect(() => {
    if (!undo) return;
    const t = setTimeout(() => setUndo(null), 5000);
    return () => clearTimeout(t);
  }, [undo]);

  /* ---------- article actions ---------- */

  const openDetails = () => {
    setArticleNote(item.note);
    setNewTag('');
    setDetails(true);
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

  /* ---------- page wiring: stable callbacks that read the latest state ---------- */

  const latest = useRef({ item, panelOpen, noteOpen, openHighlight, closePanel, openDetails });
  useEffect(() => {
    latest.current = { item, panelOpen, noteOpen, openHighlight, closePanel, openDetails };
  });

  const page = useMemo(
    () => ({
      onSelection: async (q: string | null) => {
        if (q) {
          setEditing(null);
          setQuote(q);
          // While typing a note the page loses its selection; keep the panel open.
        } else if (!latest.current.noteOpen) setQuote(null);
      },
      onHighlightPress: async (hid: string) => {
        const h = latest.current.item.highlights.find((x) => x.id === hid);
        if (h) latest.current.openHighlight(h);
      },
      onTap: async () => {
        if (latest.current.panelOpen) latest.current.closePanel();
      },
      onOpenLink: async (href: string) => {
        if (/^https?:\/\//i.test(href)) await WebBrowser.openBrowserAsync(href);
      },
      onProgress: async (p: number, block: number) => {
        firstVisible.current = block;
        if (Math.abs(p - lastSaved.current) > 0.01 || (p === 1 && lastSaved.current !== 1)) {
          lastSaved.current = p;
          setReadFraction(p);
          void setProgress(latest.current.item.id, p);
        }
      },
      onBlocks: async (texts: string[]) => {
        blocks.current = texts;
      },
      onEndAction: async (action: EndAction) => {
        const it = latest.current.item;
        if (action === 'archive') {
          await setArchived([it.id], !it.archived);
          if (!it.archived) router.back();
        } else if (action === 'favorite') await setFavorited([it.id], !it.favorited);
        else if (action === 'details') latest.current.openDetails();
        else await WebBrowser.openBrowserAsync(it.url);
      },
      resolveImage: (src: string) => readerImage(src),
    }),
    [],
  );

  const look = useMemo<ReaderLook>(
    () => ({
      bg: paper.bg,
      text: paper.text,
      muted: paper.muted,
      accent: paper.accent,
      border: paper.border,
      element: paper.element,
      font: READER_FONTS[prefs.font].css,
      fontSize: prefs.fontSize,
      lineHeight: prefs.lineHeight,
    }),
    [paper, prefs.font, prefs.fontSize, prefs.lineHeight],
  );

  // Rows are re-read on every local change; only re-paint when a highlight actually changed.
  const highlightsKey = JSON.stringify(item.highlights.map((h) => [h.id, h.text, h.color]));
  const paintable = useMemo(
    () => (JSON.parse(highlightsKey) as string[][]).map(([hid, text, color]) => ({ id: hid, text, color })),
    [highlightsKey],
  );
  const byline = [item.siteName, item.author, item.readingMinutes ? `${item.readingMinutes} min` : ''].filter(Boolean).join(' · ');

  const panelQuote = current?.text ?? quote ?? '';
  const activeInk = current?.color;

  return (
    <ThemeOverride.Provider value={theme}>
      <SafeAreaView edges={['top']} style={[styles.flex, { backgroundColor: paper.bg }]}>
        <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={styles.bar}>
            <IconButton name="chevron-back" label="Back" color={paper.text} onPress={() => router.back()} />
            <View style={styles.barRight}>
              <IconButton
                name={speaking != null ? 'stop-circle-outline' : 'headset-outline'}
                label={speaking != null ? 'Stop listening' : 'Listen'}
                color={speaking != null ? paper.accent : paper.text}
                onPress={toggleSpeak}
              />
              <IconButton
                name={item.favorited ? 'heart' : 'heart-outline'}
                label={item.favorited ? 'Unfavorite' : 'Favorite'}
                color={item.favorited ? paper.accent : paper.text}
                onPress={() => void setFavorited([item.id], !item.favorited)}
              />
              <IconButton
                name={item.archived ? 'arrow-undo-outline' : 'archive-outline'}
                label={item.archived ? 'Move to inbox' : 'Archive'}
                color={paper.text}
                onPress={() => void setArchived([item.id], !item.archived)}
              />
              {ai.enabled ? (
                <IconButton name="sparkles-outline" label="Gist and Ask" color={paper.text} onPress={() => router.push({ pathname: '/ai/article/[id]', params: { id: item.id } })} />
              ) : null}
              <IconButton name="text-outline" label="Typography" color={paper.text} onPress={() => setTypeSheet(true)} />
              <IconButton name="ellipsis-horizontal" label="Details" color={paper.text} onPress={openDetails} />
            </View>
          </View>

          {missingBody ? (
            <View style={styles.status}>
              <ThemedText type="serif" style={{ color: paper.text }}>
                {item.title}
              </ThemedText>
              <ThemedText style={{ color: paper.muted }}>
                {fetchState === 'failed' ? `Could not fetch the full text${fetchError ? `: ${fetchError}` : '.'}` : 'Fetching the full text…'}
              </ThemedText>
              {fetchState === 'failed' ? <Button label="Try again" kind="plain" onPress={loadBody} /> : null}
              <Button label="Open original" kind="plain" onPress={() => WebBrowser.openBrowserAsync(item.url)} />
            </View>
          ) : (
            <ReaderPage
              html={item.contentHtml}
              articleUrl={item.url}
              apiOrigin={API_URL}
              nativeImages={prefs.offlineImages}
              title={item.title}
              byline={byline}
              highlights={paintable}
              activeId={editing}
              inks={HighlightColors}
              look={look}
              initialProgress={prefs.resume ? savedProgress : 0}
              bottomInset={panelOpen ? panelH : 0}
              clearSelection={clearSel}
              speaking={speaking}
              archived={item.archived}
              favorited={item.favorited}
              {...page}
            />
          )}

          {panelOpen ? null : (
            <View style={[styles.progress, { backgroundColor: paper.muted + '33', marginBottom: insets.bottom }]}>
              <View style={{ height: 2, width: `${readFraction * 100}%`, backgroundColor: paper.accent }} />
            </View>
          )}

          {undo && !panelOpen ? (
            <View style={[styles.toast, { backgroundColor: paper.text, bottom: insets.bottom + Spacing.three }]}>
              <ThemedText type="small" style={{ color: paper.bg }}>
                Highlight removed
              </ThemedText>
              <Pressable
                accessibilityRole="button"
                hitSlop={8}
                onPress={() => {
                  void restoreHighlight(item.id, undo);
                  setUndo(null);
                }}>
                <ThemedText type="smallBold" style={{ color: paper.bg }}>
                  Undo
                </ThemedText>
              </Pressable>
            </View>
          ) : null}

          {panelOpen ? (
            <Animated.View
              entering={SlideInDown.duration(220)}
              exiting={SlideOutDown.duration(160)}
              onLayout={(e) => setPanelH(e.nativeEvent.layout.height)}
              style={[styles.panel, { backgroundColor: paper.element, borderTopColor: paper.border, paddingBottom: insets.bottom + Spacing.three }]}>
              <View style={styles.panelHead}>
                <ThemedText type="smallBold" style={{ color: paper.text }}>
                  {current ? 'Highlight' : 'Highlight selection'}
                </ThemedText>
                <IconButton name="close" label="Cancel" color={paper.muted} onPress={closePanel} />
              </View>
              <ThemedText numberOfLines={3} style={[styles.quote, { color: paper.muted }]}>
                “{panelQuote}”
              </ThemedText>
              <View style={styles.inkRow}>
                {INKS.map((c) => {
                  const on = current ? activeInk === c : prefs.ink === c;
                  return (
                    <Pressable
                      key={c}
                      accessibilityRole="button"
                      accessibilityLabel={current ? `Change to ${c}` : `Highlight in ${c}`}
                      accessibilityState={{ selected: on }}
                      onPress={() => applyInk(c)}
                      style={({ pressed }) => [
                        styles.ink,
                        { borderColor: on ? paper.text : paper.border, backgroundColor: paper.bg, opacity: pressed ? 0.6 : 1 },
                      ]}>
                      <View style={[styles.inkDot, { backgroundColor: HighlightSwatches[c] }]} />
                      <ThemedText type="small" style={{ color: paper.text }}>
                        {inkLabel(c)}
                      </ThemedText>
                    </Pressable>
                  );
                })}
              </View>
              <View style={styles.tools}>
                <IconButton name={noteOpen ? 'create' : 'create-outline'} label="Note" color={paper.text} onPress={() => setNoteOpen((v) => !v)} />
                <IconButton name="copy-outline" label="Copy" color={paper.text} onPress={copy} />
                {ai.enabled ? (
                  <>
                    <IconButton name="chatbubble-ellipses-outline" label="Ask about this passage" color={paper.text} onPress={askAbout} />
                    <IconButton
                      name={drafting ? 'hourglass-outline' : 'sparkles-outline'}
                      label="Draft a note with AI"
                      color={paper.text}
                      onPress={() => void draftNote()}
                    />
                  </>
                ) : null}
                {current ? <IconButton name="trash-outline" label="Remove highlight" color={theme.danger} onPress={remove} /> : null}
              </View>
              {noteOpen ? (
                <View style={styles.noteRow}>
                  <Field
                    placeholder="Add a note (optional)"
                    value={note}
                    onChangeText={setNote}
                    maxLength={HIGHLIGHT_NOTE_MAX}
                    multiline
                    autoFocus={!current?.note}
                    style={styles.flex}
                  />
                  {current ? <Button label="Save" onPress={saveNote} /> : null}
                </View>
              ) : null}
            </Animated.View>
          ) : null}
        </KeyboardAvoidingView>

        <Sheet visible={typeSheet} onClose={() => setTypeSheet(false)} title="Typography">
          <View style={styles.rowWrap}>
            {READER_FONT_IDS.map((f) => (
              <Chip key={f} label={READER_FONTS[f].label} selected={prefs.font === f} onPress={() => setPrefs({ font: f })} />
            ))}
          </View>
          <View style={styles.rowWrap}>
            <Chip label="A−" onPress={() => setPrefs({ fontSize: Math.max(FONT_SIZE.min, prefs.fontSize - 1) })} />
            <ThemedText>{prefs.fontSize}pt</ThemedText>
            <Chip label="A+" onPress={() => setPrefs({ fontSize: Math.min(FONT_SIZE.max, prefs.fontSize + 1) })} />
            <Chip label="Tight" selected={prefs.lineHeight === 1.4} onPress={() => setPrefs({ lineHeight: 1.4 })} />
            <Chip label="Normal" selected={prefs.lineHeight === 1.6} onPress={() => setPrefs({ lineHeight: 1.6 })} />
            <Chip label="Roomy" selected={prefs.lineHeight === 1.8} onPress={() => setPrefs({ lineHeight: 1.8 })} />
          </View>
          <View style={styles.rowWrap}>
            {PAPER_TONES.map((p) => (
              <Chip key={p} label={paperLabel(p)} selected={prefs.paper === p} onPress={() => setPrefs({ paper: p })} />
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
            label="Copy link"
            kind="plain"
            icon="link-outline"
            onPress={() => {
              void Clipboard.setStringAsync(item.url);
              setDetails(false);
            }}
          />
          <Button label="Open original" kind="plain" icon="open-outline" onPress={() => WebBrowser.openBrowserAsync(item.url)} />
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
  progress: { height: 2 },
  rowWrap: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.two },
  status: { flex: 1, gap: Spacing.three, padding: Spacing.four },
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
  inkRow: { flexDirection: 'row', gap: Spacing.two },
  ink: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1.5,
  },
  inkDot: { width: 16, height: 16, borderRadius: 8 },
  tools: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  noteRow: { flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.two },
  toast: {
    position: 'absolute',
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: 999,
  },
});
