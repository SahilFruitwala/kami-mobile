import { router, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Cover } from '@/components/cover';
import { PlaceFields } from '@/components/shelves/place-fields';
import { PickedPlace, PlaceSearch } from '@/components/shelves/place-search';
import { ThemedText } from '@/components/themed-text';
import { Button, Chip, ChipRow, Field, IconButton } from '@/components/ui';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useDebounced } from '@/hooks/use-debounced';
import { useSharedShelf, useSharedShelves } from '@/hooks/use-shared-shelves';
import { useLinkPreview, useLookup, usePlaceSearch, usePlaceSearchAvailable, useShelfMutations } from '@/hooks/use-shelves';
import { useTheme } from '@/hooks/use-theme';
import { describeError, isNotConfigured } from '@/lib/api/errors';
import type { ItemStatus, LookupResult, PlaceResult, ShelfDuplicate, ShelfTab } from '@/lib/api/types';
import { pickedPlace } from '@/lib/places';
import { shelfIdFrom, switcherFor } from '@/lib/shelf-sharing';
import { SHELF_TABS, isPlaceTab, statusLabels, statusText, tabFromSegment, toNewShelfItem } from '@/lib/shelves';

const TYPES: { tab: ShelfTab; label: string; hint: string }[] = [
  { tab: 'movie', label: 'Movie', hint: 'Search movies by title' },
  { tab: 'tv', label: 'Series', hint: 'Search series by title' },
  { tab: 'book', label: 'Book', hint: 'Search books by title or author' },
  { tab: 'wishlist', label: 'Wishlist', hint: 'Paste a product link' },
  { tab: 'place', label: 'Place', hint: 'Name and city' },
  { tab: 'restaurant', label: 'Restaurant', hint: 'Name and city' },
];

const metaLine = (m: Record<string, string>) => [m.year, m.genre, m.author].filter(Boolean).join(' · ');

/**
 * Add to a shelf: find it (TMDB / Open Library / link preview) → check the details → save (web `AddShelfDialog`).
 * Places are typed in by hand, with a Google search step first when the server has a key for it.
 * With a `shelf` param it adds to that shared shelf, and the type is the shelf's.
 */
export default function AddShelfScreen() {
  const theme = useTheme();
  const params = useLocalSearchParams<{ tab?: string; shelf?: string }>();
  const shelfId = shelfIdFrom(params.shelf);
  const shared = useSharedShelf(shelfId).data;
  const sharedShelves = useSharedShelves().data;
  const [tab, setTab] = useState<ShelfTab>(() => tabFromSegment(params.tab) ?? 'movie');
  const [query, setQuery] = useState('');
  const debounced = useDebounced(query.trim());
  const [manual, setManual] = useState(false);
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [link, setLink] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [metadata, setMetadata] = useState<Record<string, string>>({});
  /** Matches already on the shelf, with the status being saved so "Add anyway" keeps it. */
  const [duplicates, setDuplicates] = useState<{ matches: ShelfDuplicate[]; status: 'to_try' | 'done' } | null>(null);
  const [googlePlace, setGooglePlace] = useState<PlaceResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const m = useShelfMutations(shelfId != null);
  const preview = useLinkPreview();
  const lookup = useLookup(tab, manual ? '' : debounced);
  const type = TYPES.find((t) => t.tab === tab)!;
  const labels = statusLabels(tab);
  const isPlace = isPlaceTab(tab);
  const placeStatus = usePlaceSearchAvailable(isPlace);
  const placeSearch = usePlaceSearch();
  /** Nothing to search with: places go straight to the form. */
  const formOnly = isPlace && !placeStatus.checking && !placeStatus.available;
  const showForm = manual || title !== '' || googlePlace != null || formOnly;
  const blockDuplicates = tab === 'movie' || tab === 'tv';
  const saving = m.add.isPending || m.duplicates.isPending;
  /** Which shelf it goes on, when there is more than one. */
  const target = shelfId
    ? { name: shared?.name ?? 'a shared shelf', seenBy: 'Everyone on it will see this, notes included.' }
    : switcherFor(sharedShelves, tab, undefined).show
      ? { name: `My ${SHELF_TABS.find((t) => t.tab === tab)!.label.toLowerCase()}`, seenBy: 'Only you can see it.' }
      : null;

  const clearPick = () => {
    setTitle('');
    setLink('');
    setImageUrl('');
    setMetadata({});
    setGooglePlace(null);
    setDuplicates(null);
    setError(null);
  };

  const switchTab = (t: ShelfTab) => {
    setTab(t);
    setQuery('');
    setManual(false);
    placeSearch.reset();
    clearPick();
  };

  const pick = (r: LookupResult) => {
    setTitle(r.title);
    setLink(r.link ?? '');
    setImageUrl(r.imageUrl ?? '');
    setMetadata(r.metadata);
    setDuplicates(null);
    setError(null);
  };

  const pickPlace = (searched: string, place: PlaceResult) => {
    pick(pickedPlace(searched, place.placeId));
    setGooglePlace(place);
  };

  const fetchByUrl = async () => {
    const raw = query.trim();
    if (!raw || preview.isPending) return;
    setError(null);
    try {
      const r = await preview.mutateAsync(raw);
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
    }
  };

  const save = async (status: 'to_try' | 'done') => {
    if (!title.trim() || saving) return;
    setError(null);
    if (!duplicates) {
      try {
        const found = await m.duplicates.mutateAsync({ tab, shelfId, title: title.trim(), tmdbId: metadata.tmdbId });
        if (found.length) return setDuplicates({ matches: found, status });
      } catch (e) {
        return setError(describeError(e, 'Duplicate check failed.'));
      }
    } else if (blockDuplicates) return;
    try {
      await m.add.mutateAsync({ tab, shelfId, ...toNewShelfItem({ title, notes, link, imageUrl, metadata }, status) });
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
          <ThemedText type="heading">{showForm && !formOnly ? 'Check the details' : `Add a ${type.label.toLowerCase()}`}</ThemedText>
          <IconButton name="close" label="Close" color={theme.textSecondary} onPress={() => router.back()} />
        </View>
        {shelfId ? null : (
          <ChipRow>
            {TYPES.map((t) => (
              <Chip key={t.tab} label={t.label} selected={tab === t.tab} onPress={() => switchTab(t.tab)} />
            ))}
          </ChipRow>
        )}

        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>
          {target ? (
            <ThemedText type="small" themeColor="textSecondary">
              Adding to <ThemedText type="smallBold">{target.name}</ThemedText>. {target.seenBy}
            </ThemedText>
          ) : null}
          {!showForm && isPlace ? (
            placeStatus.checking ? (
              <ActivityIndicator color={theme.textSecondary} style={styles.spinner} />
            ) : (
              <PlaceSearch
                key={tab}
                tab={tab}
                search={placeSearch}
                onPick={pickPlace}
                onManual={(name) => {
                  setTitle(name);
                  setManual(true);
                }}
              />
            )
          ) : !showForm ? (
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
                  <Button label={preview.isPending ? 'Reading…' : 'Fetch'} onPress={fetchByUrl} disabled={!query.trim() || preview.isPending} />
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
              {googlePlace ? <PickedPlace place={googlePlace} /> : null}
              {!isPlace && (imageUrl || metaLine(metadata) || metadata.overview || metadata.description) ? (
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
                placeholder={isPlace ? 'Name' : 'Title'}
                accessibilityLabel={isPlace ? 'Name' : 'Title'}
                maxLength={300}
                value={title}
                onChangeText={(t) => {
                  setTitle(t);
                  setDuplicates(null);
                }}
                autoCapitalize={isPlace ? 'words' : 'sentences'}
                autoFocus={(manual || formOnly) && !title}
              />
              {isPlaceTab(tab) ? (
                <PlaceFields tab={tab} values={metadata} onChange={(field, value) => setMetadata((m) => ({ ...m, [field]: value }))} />
              ) : null}
              <Field
                placeholder="Notes — who recommended it, why it's on the list…"
                value={notes}
                onChangeText={setNotes}
                multiline
                autoCapitalize="sentences"
                style={styles.notes}
              />
              <Field placeholder="Link (optional)" keyboardType="url" value={link} onChangeText={setLink} />
              {manual || isPlace ? <Field placeholder="Image URL (optional)" keyboardType="url" value={imageUrl} onChangeText={setImageUrl} /> : null}

              {duplicates ? (
                <View style={[styles.warn, { borderColor: theme.danger }]}>
                  <ThemedText type="smallBold" themeColor="danger">
                    {shelfId ? `Already on ${shared?.name ?? 'this shared shelf'}` : 'Already on your shelf'}
                  </ThemedText>
                  {duplicates.matches.map((d) => (
                    <ThemedText key={d.id} type="small">
                      “{d.title}” · {statusText(tab, d.status as ItemStatus)}
                    </ThemedText>
                  ))}
                </View>
              ) : null}
              {error ? (
                <ThemedText type="small" themeColor="danger">
                  {error}
                </ThemedText>
              ) : null}

              {duplicates && blockDuplicates ? (
                <Button label="Done" onPress={() => router.back()} />
              ) : duplicates ? (
                <Button label="Add anyway" onPress={() => save(duplicates.status)} disabled={!title.trim() || saving} />
              ) : (
                <View style={styles.inline}>
                  <Button label={`Add · ${labels.toTry}`} onPress={() => save('to_try')} disabled={!title.trim() || saving} style={styles.flex} />
                  <Button label={labels.done} kind="plain" onPress={() => save('done')} disabled={!title.trim() || saving} />
                </View>
              )}
              {formOnly ? null : (
                <Button
                  label="Back to search"
                  kind="plain"
                  icon="arrow-back"
                  onPress={() => {
                    clearPick();
                    setManual(false);
                  }}
                />
              )}
            </>
          )}
          {/* Being invited needs nothing switched on, so there has to be a way in without a shared shelf showing. */}
          {sharedShelves && !shelfId && title === '' ? (
            <Button label="Have an invite to a shared shelf?" kind="plain" icon="key-outline" onPress={() => router.replace('/shelves/join')} />
          ) : null}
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
