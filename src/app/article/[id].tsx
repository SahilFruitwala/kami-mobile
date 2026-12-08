import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { memo, useCallback, useMemo, useRef, useState, type ComponentProps } from 'react';
import { Alert, KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { AudioSheet } from '@/components/reader/audio-sheet';
import { DetailsSheet } from '@/components/reader/details-sheet';
import { GistSheet } from '@/components/reader/gist-sheet';
import { HighlightPanel } from '@/components/reader/highlight-panel';
import ReaderBody, { type EndAction, type ReaderLook } from '@/components/reader/reader-body';
import { TypographySheet } from '@/components/reader/typography-sheet';
import { useBodyFetch } from '@/components/reader/use-body-fetch';
import { useReadAloud } from '@/components/reader/use-read-aloud';
import { ThemedText } from '@/components/themed-text';
import { showToast } from '@/components/toast';
import { Button, Empty, IconButton, ProgressBar } from '@/components/ui';
import { HighlightColors, Papers, Spacing, paperTheme, type HighlightColor } from '@/constants/theme';
import { useAiStatus, useAutoTidy } from '@/hooks/use-ai';
import { useLatest } from '@/hooks/use-latest';
import { useItem, useSavedProgress } from '@/hooks/use-library';
import { useNarration } from '@/hooks/use-narration';
import { useNarrationPlayer } from '@/hooks/use-narration-player';
import { ThemeOverride } from '@/hooks/use-theme';
import { API_URL } from '@/lib/api/client';
import type { Highlight } from '@/lib/api/types';
import { setProgress, type LocalItem } from '@/lib/db/items';
import { addHighlight, removeHighlight, removeItems, restoreHighlight, setArchived, setFavorited, updateHighlight } from '@/lib/library-actions';
import { READER_FONTS, usePrefs } from '@/lib/prefs';
import { fromHighlightsKey, highlightsKey } from '@/lib/reader-html';
import { readerImage } from '@/lib/reader-images';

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

  return <Reader item={item} savedProgress={savedProgress} />;
}

function Reader({ item, savedProgress }: { item: LocalItem; savedProgress: number }) {
  const prefs = usePrefs((s) => s.prefs);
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
  const [typeSheet, setTypeSheet] = useState(false);
  const [details, setDetails] = useState(false);
  const [gist, setGist] = useState(false);
  const [audio, setAudio] = useState(false);
  const ai = useAiStatus();
  useAutoTidy(item, ai.enabled);
  const [readFraction, setReadFraction] = useState(savedProgress);

  const blocks = useRef<string[]>([]);
  const firstVisible = useRef(0);
  const lastSaved = useRef(savedProgress);

  const current = editing ? (item.highlights.find((h) => h.id === editing) ?? null) : null;
  const panelOpen = quote != null || current != null;

  const missingBody = !item.contentHtml;
  const body = useBodyFetch(item.id, missingBody);
  const voice = useReadAloud({ rate: prefs.ttsRate, voice: prefs.ttsVoice });
  const toggleSpeak = () => (voice.speaking != null ? voice.stop() : voice.start(blocks.current, firstVisible.current));
  // Server-made audio, when the account has narration. The player lives as long as the reader.
  const narration = useNarration(item.id, ai.narration);
  const ready = narration.view?.state === 'ready' ? narration.view : null;
  const player = useNarrationPlayer({
    articleId: item.id,
    audio: ready,
    title: item.title,
    artist: item.author || item.siteName,
    speed: prefs.narrationSpeed,
  });
  const listening = player.playing || voice.speaking != null;
  const onListen = () => (ai.narration ? setAudio(true) : toggleSpeak());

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
    if (current) void updateHighlight(item.id, current.id, { color, note: note.trim() });
    else if (quote) void addHighlight(item.id, quote, color, note.trim());
    closePanel();
  };

  const saveNote = () => {
    if (current) void updateHighlight(item.id, current.id, { note: note.trim() });
    closePanel();
  };

  const remove = () => {
    if (!current) return;
    const removed = current;
    void removeHighlight(item.id, removed.id);
    closePanel();
    showToast('Highlight removed', { label: 'Undo', onPress: () => void restoreHighlight(item.id, removed) });
  };

  const copy = async () => {
    await Clipboard.setStringAsync(current?.text ?? quote ?? '');
    closePanel();
  };

  /* ---------- article actions ---------- */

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

  const latest = useLatest({ item, panelOpen, noteOpen, openHighlight, closePanel });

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
        else if (action === 'details') setDetails(true);
        else await WebBrowser.openBrowserAsync(it.url);
      },
      resolveImage: (src: string) => readerImage(src),
    }),
    [latest],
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
  const paintKey = highlightsKey(item.highlights);
  const paintable = useMemo(() => fromHighlightsKey(paintKey), [paintKey]);
  const byline = [item.siteName, item.author, item.readingMinutes ? `${item.readingMinutes} min` : ''].filter(Boolean).join(' · ');
  const speaking = voice.speaking;

  return (
    <ThemeOverride.Provider value={theme}>
      <SafeAreaView edges={['top']} style={[styles.flex, { backgroundColor: paper.bg }]}>
        <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={styles.bar}>
            <IconButton name="chevron-back" label="Back" onPress={() => router.back()} />
            <View style={styles.barRight}>
              <IconButton
                name={!ai.narration && speaking != null ? 'stop-circle-outline' : 'headset-outline'}
                label={!ai.narration && speaking != null ? 'Stop listening' : 'Listen'}
                active={listening}
                onPress={onListen}
              />
              {ai.enabled ? <IconButton name="sparkles-outline" label="Gist" active={gist} onPress={() => setGist(true)} /> : null}
              <IconButton
                name={item.favorited ? 'heart' : 'heart-outline'}
                label={item.favorited ? 'Unfavorite' : 'Favorite'}
                active={item.favorited}
                onPress={() => void setFavorited([item.id], !item.favorited)}
              />
              <IconButton
                name={item.archived ? 'arrow-undo-outline' : 'archive-outline'}
                label={item.archived ? 'Move to inbox' : 'Archive'}
                onPress={() => void setArchived([item.id], !item.archived)}
              />
              <IconButton name="text-outline" label="Typography" onPress={() => setTypeSheet(true)} />
              <IconButton name="ellipsis-horizontal" label="Details" onPress={() => setDetails(true)} />
            </View>
          </View>

          {missingBody ? (
            <View style={styles.status}>
              <ThemedText type="serif">{item.title}</ThemedText>
              <ThemedText themeColor="textSecondary">
                {body.state === 'failed' ? `Could not fetch the full text${body.error ? `: ${body.error}` : '.'}` : 'Fetching the full text…'}
              </ThemedText>
              {body.state === 'failed' ? <Button label="Try again" kind="plain" onPress={body.retry} /> : null}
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
            <View style={{ marginBottom: insets.bottom }}>
              <ProgressBar value={readFraction} height={2} />
            </View>
          )}

          {panelOpen ? (
            <HighlightPanel
              quote={current?.text ?? quote ?? ''}
              editing={current != null}
              ink={current?.color ?? prefs.ink}
              note={note}
              hasNote={!!current?.note}
              noteOpen={noteOpen}
              onNoteChange={setNote}
              onToggleNote={() => setNoteOpen((v) => !v)}
              onInk={applyInk}
              onSaveNote={saveNote}
              onCopy={copy}
              onRemove={remove}
              onClose={closePanel}
              onLayout={(e) => setPanelH(e.nativeEvent.layout.height)}
            />
          ) : null}
        </KeyboardAvoidingView>

        <TypographySheet visible={typeSheet} onClose={() => setTypeSheet(false)} />
        <AudioSheet
          visible={audio}
          onClose={() => setAudio(false)}
          narration={narration}
          player={player}
          deviceVoice={{ speaking: speaking != null, toggle: toggleSpeak }}
        />
        <GistSheet visible={gist} item={item} onClose={() => setGist(false)} />
        <DetailsSheet visible={details} item={item} onClose={() => setDetails(false)} onDelete={confirmDelete} />
      </SafeAreaView>
    </ThemeOverride.Provider>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: Spacing.two },
  barRight: { flexDirection: 'row', alignItems: 'center' },
  status: { flex: 1, gap: Spacing.three, padding: Spacing.four },
});
