import { router, useLocalSearchParams } from 'expo-router';
import * as Speech from 'expo-speech';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { readMinutes } from '@/components/article-row';
import { ThemedText } from '@/components/themed-text';
import { Button, Chip, Empty, Field, IconButton, Sheet } from '@/components/ui';
import { Fonts, HighlightColors, MaxContentWidth, Papers, Spacing, type HighlightColor, type PaperTone } from '@/constants/theme';
import { useStore } from '@/lib/store';

export default function ReaderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const article = useStore((s) => s.articles.find((a) => a.id === id));
  const allHighlights = useStore((s) => s.highlights);
  const prefs = useStore((s) => s.prefs);
  const { patchArticle, deleteArticle, addHighlight, patchHighlight, deleteHighlight, setPrefs } = useStore.getState();

  const highlights = useMemo(() => allHighlights.filter((h) => h.articleId === id), [allHighlights, id]);
  const paper = Papers[prefs.paper];

  const [type, setType] = useState(false);
  const [details, setDetails] = useState(false);
  const [block, setBlock] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [tags, setTags] = useState('');
  const [speaking, setSpeaking] = useState(false);

  const scroll = useRef<ScrollView>(null);
  const restored = useRef(false);
  const lastSaved = useRef(0);

  useEffect(() => () => void Speech.stop(), []);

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
    Speech.speak(article.blocks.map((b) => b.replace(/^# /, '')).join('\n\n'), {
      onDone: () => setSpeaking(false),
      onStopped: () => setSpeaking(false),
      onError: () => setSpeaking(false),
    });
  };

  const openBlock = (i: number) => {
    setNote(highlights.find((h) => h.block === i)?.note ?? '');
    setBlock(i);
  };
  const current = block == null ? undefined : highlights.find((h) => h.block === block);
  const closeBlock = () => setBlock(null);

  const applyColor = (color: HighlightColor) => {
    if (block == null) return;
    if (current) patchHighlight(current.id, { color, note: note.trim() || undefined });
    else
      addHighlight({
        articleId: article.id,
        block,
        text: article.blocks[block].replace(/^# /, ''),
        color,
        note: note.trim() || undefined,
      });
    closeBlock();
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

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: paper.bg }]}>
      <View style={styles.bar}>
        <IconButton name="chevron-back" label="Back" color={paper.text} onPress={() => router.back()} />
        <View style={styles.barRight}>
          <IconButton name={speaking ? 'stop-circle-outline' : 'headset-outline'} label={speaking ? 'Stop listening' : 'Listen'} color={paper.text} onPress={toggleSpeak} />
          <IconButton name={article.favorite ? 'heart' : 'heart-outline'} label="Favorite" color={article.favorite ? '#C0502D' : paper.text} onPress={() => patchArticle(article.id, { favorite: !article.favorite })} />
          <IconButton name={article.status === 'archive' ? 'arrow-undo-outline' : 'archive-outline'} label={article.status === 'archive' ? 'Move to inbox' : 'Archive'} color={paper.text} onPress={() => patchArticle(article.id, { status: article.status === 'archive' ? 'inbox' : 'archive' })} />
          <IconButton name="text-outline" label="Typography" color={paper.text} onPress={() => setType(true)} />
          <IconButton name="ellipsis-horizontal" label="Details" color={paper.text} onPress={() => { setNote(article.note ?? ''); setTags(article.tags.join(', ')); setDetails(true); }} />
        </View>
      </View>

      <ScrollView
        ref={scroll}
        onScroll={onScroll}
        scrollEventThrottle={64}
        onContentSizeChange={(_, h) => {
          if (!restored.current && article.progress > 0 && article.progress < 1) {
            restored.current = true;
            scroll.current?.scrollTo({ y: article.progress * h, animated: false });
          }
        }}
        contentContainerStyle={styles.content}>
        <View style={styles.column}>
          <Pressable onPress={() => WebBrowser.openBrowserAsync(article.url)} accessibilityRole="link">
            <ThemedText type="caption" style={{ color: paper.muted }}>
              {article.site}
              {article.author ? ` · ${article.author}` : ''} · {readMinutes(article)} min
            </ThemedText>
          </Pressable>
          <ThemedText style={{ color: paper.text, fontFamily: Fonts.serif, fontSize: prefs.fontSize + 12, lineHeight: (prefs.fontSize + 12) * 1.2, fontWeight: '700' }}>
            {article.title}
          </ThemedText>
          {article.blocks.map((b, i) => {
            const heading = b.startsWith('# ');
            const h = highlights.find((x) => x.block === i);
            const size = heading ? prefs.fontSize + 4 : prefs.fontSize;
            return (
              <Pressable key={i} onLongPress={() => openBlock(i)} delayLongPress={350} accessibilityHint="Long press to highlight">
                <ThemedText
                  selectable
                  style={{
                    color: paper.text,
                    fontFamily,
                    fontSize: size,
                    lineHeight: size * prefs.lineHeight,
                    fontWeight: heading ? '700' : '400',
                    backgroundColor: h ? HighlightColors[h.color] : undefined,
                  }}>
                  {heading ? b.slice(2) : b}
                </ThemedText>
                {h?.note ? (
                  <ThemedText type="small" style={{ color: paper.muted, marginTop: Spacing.one }}>
                    ✎ {h.note}
                  </ThemedText>
                ) : null}
              </Pressable>
            );
          })}
          <Button label="Open original" kind="plain" onPress={() => WebBrowser.openBrowserAsync(article.url)} />
        </View>
      </ScrollView>

      <View style={[styles.progress, { backgroundColor: paper.muted + '33' }]}>
        <View style={{ height: 2, width: `${article.progress * 100}%`, backgroundColor: '#B5502D' }} />
      </View>

      <Sheet visible={block != null} onClose={closeBlock} title={current ? 'Edit highlight' : 'Highlight paragraph'}>
        <View style={styles.rowWrap}>
          {(Object.keys(HighlightColors) as HighlightColor[]).map((c) => (
            <Pressable key={c} accessibilityRole="button" accessibilityLabel={`Highlight ${c}`} onPress={() => applyColor(c)} style={[styles.swatch, { backgroundColor: HighlightColors[c], borderColor: current?.color === c ? '#000' : 'transparent' }]} />
          ))}
        </View>
        <Field placeholder="Add a note (optional)" value={note} onChangeText={setNote} multiline />
        {current ? (
          <Button label="Remove highlight" kind="danger" onPress={() => { deleteHighlight(current.id); closeBlock(); }} />
        ) : null}
      </Sheet>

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
        <Field placeholder="Note on this article" value={note} onChangeText={setNote} multiline />
        <Button
          label="Save"
          onPress={() => {
            patchArticle(article.id, {
              tags: [...new Set(tags.split(',').map((t) => t.trim().replace(/^#/, '')).filter(Boolean))],
              note: note.trim() || undefined,
            });
            setDetails(false);
          }}
        />
        <Button label="Delete article" kind="danger" onPress={() => { setDetails(false); confirmDelete(); }} />
      </Sheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: Spacing.two },
  barRight: { flexDirection: 'row', alignItems: 'center' },
  content: { paddingHorizontal: Spacing.four, paddingBottom: Spacing.six, alignItems: 'center' },
  column: { width: '100%', maxWidth: MaxContentWidth, gap: Spacing.three },
  progress: { height: 2 },
  rowWrap: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.two },
  swatch: { width: 40, height: 40, borderRadius: 20, borderWidth: 2 },
});
