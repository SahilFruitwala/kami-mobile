import * as Clipboard from 'expo-clipboard';
import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as WebBrowser from 'expo-web-browser';
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ComponentProps } from 'react';
import { Alert, KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { useHideMiniPlayer } from '@/components/player/use-mini-player';
import { AudioSheet } from '@/components/reader/audio-sheet';
import { ContentsSheet } from '@/components/reader/contents-sheet';
import { DetailsSheet } from '@/components/reader/details-sheet';
import { FOCUS_DOCK_SPACE, FocusDock } from '@/components/reader/focus-dock';
import { GistSheet } from '@/components/reader/gist-sheet';
import { HighlightPanel } from '@/components/reader/highlight-panel';
import ReaderBody, { type EndAction, type Jump, type ReaderLook } from '@/components/reader/reader-body';
import { ReaderHeader, type ListenButton } from '@/components/reader/reader-header';
import { TypographySheet } from '@/components/reader/typography-sheet';
import { useBodyFetch } from '@/components/reader/use-body-fetch';
import { useFocusMode } from '@/components/reader/use-focus-mode';
import { useReadAloud } from '@/components/reader/use-read-aloud';
import { ThemedText } from '@/components/themed-text';
import { showToast } from '@/components/toast';
import { Button, Empty, ProgressBar } from '@/components/ui';
import { HighlightColors, Papers, Spacing, paperTheme, type HighlightColor } from '@/constants/theme';
import { useAiStatus, useAutoTidy } from '@/hooks/use-ai';
import { useLatest } from '@/hooks/use-latest';
import { useItem, useSavedProgress } from '@/hooks/use-library';
import { useNarration } from '@/hooks/use-narration';
import { usePhoneVoice } from '@/hooks/use-phone-voice';
import { useNextArticle } from '@/hooks/use-next-article';
import { ThemeOverride } from '@/hooks/use-theme';
import { askAiConsent } from '@/lib/ai-consent';
import { API_URL } from '@/lib/api/client';
import type { Highlight } from '@/lib/api/types';
import { setProgress, type LocalItem } from '@/lib/db/items';
import { addHighlight, removeHighlight, removeItems, restoreHighlight, setArchived, setFavorited, updateHighlight } from '@/lib/library-actions';
import { textKey } from '@/lib/narration/phone';
import { pause as pauseNarration, trackOf, useNarrationStore } from '@/lib/narration/player';
import { READER_FONTS, usePrefs } from '@/lib/prefs';
import { fromHighlightsKey, highlightsKey } from '@/lib/reader-html';
import { readerImage } from '@/lib/reader-images';
import type { TocEntry } from '@/lib/reader-toc';
import { columnLayout } from '@/lib/reader-width';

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
  const focused = useIsFocused();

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
  const [contents, setContents] = useState(false);
  const [headings, setHeadings] = useState<TocEntry[]>([]);
  const [activeHeading, setActiveHeading] = useState<string | null>(null);
  const [jump, setJump] = useState<Jump | null>(null);
  const jumpTo = (kind: Jump['kind'], target: string) => setJump((j) => ({ kind, id: target, nonce: (j?.nonce ?? 0) + 1 }));
  const next = useNextArticle(item.id);
  const ai = useAiStatus();
  useAutoTidy(item, ai.enabled);
  const [readFraction, setReadFraction] = useState(savedProgress);

  const blocks = useRef<string[]>([]);
  const [text, setText] = useState<string | null>(null);
  const firstVisible = useRef(0);
  const lastSaved = useRef(savedProgress);

  const current = editing ? (item.highlights.find((h) => h.id === editing) ?? null) : null;
  const panelOpen = quote != null || current != null;

  const missingBody = !item.contentHtml;
  const body = useBodyFetch(item.id, missingBody);
  const voice = useReadAloud({ rate: prefs.ttsRate, voice: prefs.ttsVoice });
  // One voice at a time: narration started from here or the mini player quiets the phone's voice, and the other way round.
  const stopVoice = voice.stop;
  useEffect(() => useNarrationStore.subscribe((now, before) => now.playing && !before.playing && stopVoice()), [stopVoice]);
  const toggleSpeak = () => {
    if (voice.speaking != null) return stopVoice();
    pauseNarration();
    voice.start(blocks.current, firstVisible.current);
  };
  // Server-made audio, when the account has narration. It plays app-wide and carries on after the reader closes.
  const narration = useNarration(item.id, ai.narration);
  const playingHere = useNarrationStore((s) => s.playing && s.articleId === item.id);
  // The phone's own voice plays in the same player; where that isn't possible, it reads out loud from the reader.
  const phone = usePhoneVoice(trackOf(item), text);
  const loadedHere = useNarrationStore((s) => s.articleId === item.id);
  const listenWithPhone = () => void phone.listen(blocks.current, firstVisible.current);
  const openPlayer = () => {
    setAudio(true);
    if (!ai.narration && !loadedHere && phone.progress === null) listenWithPhone();
  };
  const speaking = phone.speaking ?? voice.speaking;
  const hasPlayer = ai.narration || phone.supported;
  const stoppable = !hasPlayer && speaking != null;
  const listen: ListenButton = {
    icon: stoppable ? 'stop-circle-outline' : 'headset-outline',
    label: stoppable ? 'Stop listening' : 'Listen',
    active: playingHere || speaking != null,
    onPress: () => (hasPlayer ? openPlayer() : toggleSpeak()),
  };

  /* ---------- highlight panel ---------- */

  const closePanel = useCallback(() => {
    setQuote(null);
    setEditing(null);
    setNoteOpen(false);
    setNote('');
    setClearSel((n) => n + 1);
  }, []);

  const focus = useFocusMode(() => {
    if (panelOpen) closePanel();
    return panelOpen;
  });
  useHideMiniPlayer(item.id, focus.on && !focus.dockVisible);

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

  const latest = useLatest({ item, panelOpen, noteOpen, openHighlight, closePanel, focus, next });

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
        else if (latest.current.focus.on) latest.current.focus.toggleDock();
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
        setText(textKey(texts));
      },
      onHeadings: async (entries: TocEntry[]) => setHeadings(entries),
      onActiveHeading: async (hid: string | null) => setActiveHeading(hid),
      onJumpMissed: async () => showToast('That highlight is no longer in the text'),
      onEndAction: async (action: EndAction) => {
        const { item: it, next: following } = latest.current;
        const open = following && ({ pathname: '/article/[id]', params: { id: following.id } } as const);
        if (action === 'next') {
          if (open) router.replace(open);
        } else if (action === 'archive') {
          await setArchived([it.id], !it.archived);
          if (it.archived) return;
          router.back();
          if (open) showToast(`Archived. ${following.label}: ${following.title}`, { label: 'Read', onPress: () => router.push(open) });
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
      ...columnLayout(prefs.columnWidth),
    }),
    [paper, prefs.font, prefs.fontSize, prefs.lineHeight, prefs.columnWidth],
  );

  // Rows are re-read on every local change; only re-paint when a highlight actually changed.
  const paintKey = highlightsKey(item.highlights);
  const paintable = useMemo(() => fromHighlightsKey(paintKey), [paintKey]);
  const byline = [item.siteName, item.author, item.readingMinutes ? `${item.readingMinutes} min` : ''].filter(Boolean).join(' · ');
  const percent = Math.round(readFraction * 100);
  const openContents = headings.length && !missingBody ? () => setContents(true) : undefined;

  return (
    <ThemeOverride.Provider value={theme}>
      {/* The clock and battery sit on the paper, whatever the phone's own theme is. */}
      {focused ? <StatusBar style={prefs.paper === 'night' ? 'light' : 'dark'} /> : null}
      <SafeAreaView edges={['top']} style={[styles.flex, { backgroundColor: paper.bg }]}>
        <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          {focus.on ? null : (
            <ReaderHeader
              item={item}
              listen={listen}
              gistOpen={gist}
              onBack={() => router.back()}
              onContents={openContents}
              onFocus={missingBody ? undefined : focus.enter}
              onGist={ai.available ? () => void askAiConsent().then((ok) => ok && setGist(true)) : undefined}
              onTypography={() => setTypeSheet(true)}
              onDetails={() => setDetails(true)}
            />
          )}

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
              heroImage={item.heroImage}
              highlights={paintable}
              activeId={editing}
              inks={HighlightColors}
              look={look}
              initialProgress={prefs.resume ? savedProgress : 0}
              bottomInset={panelOpen ? panelH : focus.on ? insets.bottom + FOCUS_DOCK_SPACE : 0}
              clearSelection={clearSel}
              jump={jump}
              speaking={speaking}
              archived={item.archived}
              favorited={item.favorited}
              nextTitle={next?.title ?? null}
              nextLabel={next?.label ?? ''}
              {...page}
            />
          )}

          {panelOpen || focus.on ? null : (
            <View style={{ marginBottom: insets.bottom }}>
              <ProgressBar value={readFraction} height={2} />
            </View>
          )}

          {focus.dockVisible && !panelOpen ? (
            <FocusDock percent={percent} listen={listen} onBack={() => router.back()} onContents={openContents} onExit={focus.exit} />
          ) : null}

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
        <ContentsSheet
          visible={contents}
          entries={headings}
          active={activeHeading}
          percent={percent}
          onJump={(hid) => jumpTo('heading', hid)}
          onClose={() => setContents(false)}
        />
        <AudioSheet
          visible={audio}
          onClose={() => setAudio(false)}
          narration={ai.narration ? narration : null}
          track={trackOf(item)}
          phone={{ ...phone, listen: listenWithPhone, remake: () => void phone.remake(blocks.current), aloud: { speaking: voice.speaking != null, toggle: toggleSpeak } }}
        />
        <GistSheet visible={gist} item={item} onClose={() => setGist(false)} />
        <DetailsSheet
          visible={details}
          item={item}
          onClose={() => setDetails(false)}
          onDelete={confirmDelete}
          onJump={(hid) => jumpTo('highlight', hid)}
        />
      </SafeAreaView>
    </ThemeOverride.Provider>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  status: { flex: 1, gap: Spacing.three, padding: Spacing.four },
});
