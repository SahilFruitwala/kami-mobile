import { router, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Cover } from '@/components/cover';
import { ThemedText } from '@/components/themed-text';
import { Button, Chip, ChipRow, Field, IconButton } from '@/components/ui';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useDebounced } from '@/hooks/use-debounced';
import { useLookup, useShelfMutations } from '@/hooks/use-shelves';
import { useTheme } from '@/hooks/use-theme';
import { lookupApi } from '@/lib/api/lookup';
import type { LookupResult, ShelfDuplicate, ShelfTab } from '@/lib/api/types';
import { statusLabels, tabFromSegment } from '@/lib/shelves';
import { describeError, isNotConfigured } from '@/lib/api/errors';

const TYPES: { tab: ShelfTab; label: string; hint: string }[] = [
  { tab: 'movie', label: 'Movie', hint: 'Search movies by title' },
  { tab: 'tv', label: 'Series', hint: 'Search series by title' },
  { tab: 'book', label: 'Book', hint: 'Search books by title or author' },
  { tab: 'wishlist', label: 'Wishlist', hint: 'Paste a product link' },
];

const metaLine = (m: Record<string, string>) => [m.year, m.genre, m.author].filter(Boolean).join(' · ');

/** Add to a shelf: find it (TMDB / Open Library / link preview) → check the details → save (web `AddShelfDialog`). */
export default function AddShelfScreen() {
  const theme = useTheme();
  const params = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<ShelfTab>(() => tabFromSegment(params.tab) ?? 'movie');
  const [query, setQuery] = useState('');
  const debounced = useDebounced(query.trim());
  const [manual, setManual] = useState(false);
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [link, setLink] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [metadata, setMetadata] = useState<Record<string, string>>({});
  const [duplicates, setDuplicates] = useState<ShelfDuplicate[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [fetchingLink, setFetchingLink] = useState(false);

  const m = useShelfMutations();
  const lookup = useLookup(tab, manual ? '' : debounced);
  const type = TYPES.find((t) => t.tab === tab)!;
  const labels = statusLabels(tab);
  const showForm = manual || title !== '';
  const blockDuplicates = tab === 'movie' || tab === 'tv';
  const saving = m.add.isPending || m.duplicates.isPending;

  const clearPick = () => {
    setTitle('');
    setLink('');
    setImageUrl('');
    setMetadata({});
    setDuplicates([]);
    setError(null);
  };

  const switchTab = (t: ShelfTab) => {
    setTab(t);
    setQuery('');
    setManual(false);
    clearPick();
  };

  const pick = (r: LookupResult) => {
    setTitle(r.title);
    setLink(r.link ?? '');
    setImageUrl(r.imageUrl ?? '');
    setMetadata(r.metadata);
    setDuplicates([]);
    setError(null);
  };

  const fetchByUrl = async () => {
    const raw = query.trim();
    if (!raw || fetchingLink) return;
    setFetchingLink(true);
    setError(null);
    try {
      const r = await lookupApi.link(raw);
      if (r) pick(r);
      else {
        setManual(true);
        setLink(raw);
        setError("Couldn't read that page — fill in the details instead.");
      }
    } catch {
      setManual(true);
      setLink(raw);
      setError("Couldn't read that page — fill in the details instead.");
    } finally {
      setFetchingLink(false);
    }
  };

  const save = async (status: 'to_try' | 'done') => {
    if (!title.trim() || saving) return;
    setError(null);
    if (duplicates.length === 0) {
      try {
        const found = await m.duplicates.mutateAsync({ tab, title: title.trim(), tmdbId: metadata.tmdbId });
        if (found.length) return setDuplicates(found);
      } catch (e) {
        return setError(describeError(e, 'Duplicate check failed.'));
      }
    } else if (blockDuplicates) return;
    try {
      const cleaned = Object.fromEntries(Object.entries(metadata).filter(([, v]) => v.trim() !== ''));
      await m.add.mutateAsync({
        tab,
        title: title.trim(),
        notes: notes.trim() || undefined,
        link: link.trim() || undefined,
        imageUrl: imageUrl.trim() || undefined,
        metadata: Object.keys(cleaned).length ? cleaned : undefined,
        status,
      });
      router.back();
    } catch (e) {
      setError(describeError(e, "Couldn't save that item."));
    }
  };

  const results = !showForm && tab !== 'wishlist' && debounced.length >= 2 ? lookup.data : undefined;

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: theme.background }]}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.head}>
          <ThemedText type="heading">{showForm ? 'Check the details' : `Add a ${type.label.toLowerCase()}`}</ThemedText>
          <IconButton name="close" label="Close" color={theme.textSecondary} onPress={() => router.back()} />
        </View>
        <ChipRow>
          {TYPES.map((t) => (
            <Chip key={t.tab} label={t.label} selected={tab === t.tab} onPress={() => switchTab(t.tab)} />
          ))}
        </ChipRow>

        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>
          {!showForm ? (
            <>
              {tab === 'wishlist' ? (
                <View style={styles.inline}>
                  <Field
                    autoFocus
                    placeholder="https://…"
                    keyboardType="url"
                    value={query}
                    onChangeText={setQuery}
                    returnKeyType="go"
                    onSubmitEditing={fetchByUrl}
                    style={styles.flex}
                  />
                  <Button label={fetchingLink ? 'Reading…' : 'Fetch'} onPress={fetchByUrl} disabled={!query.trim() || fetchingLink} />
                </View>
              ) : (
                <Field autoFocus placeholder={type.hint} value={query} onChangeText={setQuery} autoCapitalize="words" returnKeyType="search" />
              )}

              {lookup.isFetching && tab !== 'wishlist' ? <ActivityIndicator color={theme.textSecondary} style={styles.spinner} /> : null}
              {lookup.isError && tab !== 'wishlist' ? (
                <ThemedText type="small" themeColor="danger">
                  {isNotConfigured(lookup.error)
                    ? 'Search isn’t set up on the KAMI server — add it manually.'
                    : `${describeError(lookup.error, 'Lookup failed.')} You can also add it manually.`}
                </ThemedText>
              ) : null}
              {results?.length === 0 && !lookup.isFetching ? (
                <ThemedText type="small" themeColor="textSecondary">
                  Nothing found — add it manually below.
                </ThemedText>
              ) : null}
              {results?.map((r, i) => (
                <Pressable
                  key={`${r.title}-${i}`}
                  accessibilityRole="button"
                  onPress={() => pick(r)}
                  style={({ pressed }) => [styles.result, { borderColor: theme.border, opacity: pressed ? 0.6 : 1 }]}>
                  <Cover item={{ title: r.title, imageUrl: r.imageUrl ?? null }} width={40} />
                  <View style={styles.flex}>
                    <ThemedText type="smallBold" numberOfLines={2}>
                      {r.title}
                    </ThemedText>
                    {metaLine(r.metadata) ? (
                      <ThemedText type="caption" themeColor="textSecondary" numberOfLines={1}>
                        {metaLine(r.metadata)}
                      </ThemedText>
                    ) : null}
                  </View>
                </Pressable>
              ))}
              {error ? (
                <ThemedText type="small" themeColor="danger">
                  {error}
                </ThemedText>
              ) : null}
              <Button label="Add manually" kind="plain" icon="create-outline" onPress={() => setManual(true)} />
              {tab === 'movie' || tab === 'tv' ? (
                <ThemedText type="caption" themeColor="textSecondary" style={styles.center}>
                  This product uses the TMDB API but is not endorsed or certified by TMDB.
                </ThemedText>
              ) : null}
            </>
          ) : (
            <>
              {imageUrl || metaLine(metadata) || metadata.overview || metadata.description ? (
                <View style={[styles.preview, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
                  {imageUrl ? <Image source={imageUrl} style={styles.previewImage} contentFit="cover" /> : null}
                  <View style={styles.flex}>
                    {metaLine(metadata) ? (
                      <ThemedText type="caption" themeColor="textSecondary">
                        {metaLine(metadata)}
                      </ThemedText>
                    ) : null}
                    {metadata.overview || metadata.description ? (
                      <ThemedText type="small" numberOfLines={6}>
                        {metadata.overview || metadata.description}
                      </ThemedText>
                    ) : null}
                  </View>
                </View>
              ) : null}
              <Field
                placeholder="Title"
                value={title}
                onChangeText={(t) => {
                  setTitle(t);
                  setDuplicates([]);
                }}
                autoCapitalize="sentences"
                autoFocus={manual && !title}
              />
              <Field
                placeholder="Notes — who recommended it, why it's on the list…"
                value={notes}
                onChangeText={setNotes}
                multiline
                autoCapitalize="sentences"
                style={styles.notes}
              />
              <Field placeholder="Link (optional)" keyboardType="url" value={link} onChangeText={setLink} />
              {manual ? <Field placeholder="Image URL (optional)" keyboardType="url" value={imageUrl} onChangeText={setImageUrl} /> : null}

              {duplicates.length ? (
                <View style={[styles.warn, { borderColor: theme.danger }]}>
                  <ThemedText type="smallBold" themeColor="danger">
                    {blockDuplicates ? 'Already on your shelf' : 'Looks like you already have this'}
                  </ThemedText>
                  {duplicates.map((d) => (
                    <ThemedText key={d.id} type="small">
                      “{d.title}” · {d.status === 'done' ? labels.done : labels.toTry}
                    </ThemedText>
                  ))}
                  {blockDuplicates ? null : (
                    <ThemedText type="caption" themeColor="textSecondary">
                      Save again to add it anyway.
                    </ThemedText>
                  )}
                </View>
              ) : null}
              {error ? (
                <ThemedText type="small" themeColor="danger">
                  {error}
                </ThemedText>
              ) : null}

              <View style={styles.inline}>
                <Button
                  label={`Add · ${labels.toTry}`}
                  onPress={() => save('to_try')}
                  disabled={!title.trim() || saving || (blockDuplicates && duplicates.length > 0)}
                  style={styles.flex}
                />
                <Button
                  label={labels.done}
                  kind="plain"
                  onPress={() => save('done')}
                  disabled={!title.trim() || saving || (blockDuplicates && duplicates.length > 0)}
                />
              </View>
              <Button
                label="Back to search"
                kind="plain"
                icon="arrow-back"
                onPress={() => {
                  clearPick();
                  setManual(false);
                }}
              />
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: Spacing.four,
    paddingRight: Spacing.three,
    paddingTop: Spacing.three,
  },
  body: { padding: Spacing.four, paddingTop: Spacing.two, gap: Spacing.three, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center' },
  inline: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  spinner: { paddingVertical: Spacing.three },
  result: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, paddingVertical: Spacing.two, borderBottomWidth: StyleSheet.hairlineWidth },
  center: { textAlign: 'center' },
  preview: { flexDirection: 'row', gap: Spacing.three, padding: Spacing.three, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth },
  previewImage: { width: 64, height: 96, borderRadius: 4 },
  notes: { minHeight: 72, textAlignVertical: 'top' },
  warn: { borderWidth: 1, borderRadius: 12, padding: Spacing.three, gap: Spacing.one },
});
