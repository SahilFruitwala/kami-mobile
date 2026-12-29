import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Field } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useDebounced } from '@/hooks/use-debounced';
import { useLookup } from '@/hooks/use-shelves';
import { useTheme } from '@/hooks/use-theme';
import { API_URL, authHeaders } from '@/lib/api/client';
import type { LookupResult } from '@/lib/api/types';
import { sharedImageUrl } from '@/lib/shelf-sharing';

import { isCoverAddress, largeCover } from './book-record';

type Props = {
  cover: string;
  onCoverChange: (url: string) => void;
  /** Title and author as typed, to search Open Library with. */
  query: string;
  onPick: (record: LookupResult) => void;
};

/** A book's cover: preview, image address, Open Library covers, remove (web `CoverField`). */
export function CoverField({ cover, onCoverChange, query, onPick }: Props) {
  const theme = useTheme();
  const [searched, setSearched] = useState<string | null>(null);
  const [broken, setBroken] = useState<string | null>(null);
  const search = useLookup('book', searched ?? '');
  const withCovers = (search.data ?? []).filter((r) => r.imageUrl);
  const shown = cover.trim();
  // Not every half-typed address is worth a request.
  const settled = useDebounced(shown);
  const preview = settled === shown && shown && isCoverAddress(shown) && broken !== shown ? shown : null;

  const find = () => {
    // The same words again only ask again when there was no answer.
    if (query !== searched) setSearched(query);
    else if (!search.data?.length) void search.refetch();
  };

  return (
    <View style={styles.stack}>
      <ThemedText type="caption" themeColor="textSecondary">
        Cover
      </ThemedText>
      <View style={styles.row}>
        <View style={[styles.preview, { backgroundColor: theme.backgroundSelected, borderColor: theme.border }]}>
          {preview ? (
            <Preview key={preview} url={preview} onBroken={() => setBroken(preview)} />
          ) : (
            <Ionicons name="image-outline" size={22} color={theme.textSecondary} />
          )}
        </View>
        <View style={styles.side}>
          <Field
            accessibilityLabel="Cover image address"
            keyboardType="url"
            placeholder="https://… image address"
            value={cover}
            onChangeText={onCoverChange}
            maxLength={2000}
          />
          <View style={styles.actions}>
            <Button
              kind="plain"
              icon="search"
              label={search.isFetching ? 'Searching…' : 'Find covers'}
              disabled={query.length < 2 || search.isFetching}
              onPress={find}
              style={styles.action}
            />
            {shown ? <Button kind="plain" label="Remove" onPress={() => onCoverChange('')} style={styles.action} /> : null}
          </View>
          {broken && broken === shown ? (
            <ThemedText type="caption" themeColor="danger" accessibilityRole="alert">
              That address didn’t load as an image.
            </ThemedText>
          ) : null}
        </View>
      </View>

      {searched == null || search.isFetching ? null : withCovers.length > 0 ? (
        <>
          <ThemedText type="caption" themeColor="textSecondary">
            Open Library records for “{searched}”. Picking one sets the cover and fills any empty fields.
          </ThemedText>
          <View style={styles.results}>
            {withCovers.map((r) => {
              const selected = largeCover(r.imageUrl!) === shown;
              return (
                <Pressable
                  key={r.link ?? r.imageUrl}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`Use ${[r.title, r.metadata.author, r.metadata.year].filter(Boolean).join(', ')}`}
                  onPress={() => onPick(r)}
                  style={({ pressed }) => [
                    styles.result,
                    { borderColor: selected ? theme.text : 'transparent', backgroundColor: theme.backgroundSelected, opacity: pressed ? 0.6 : 1 },
                  ]}>
                  <Image source={r.imageUrl} style={StyleSheet.absoluteFill} contentFit="cover" />
                </Pressable>
              );
            })}
          </View>
        </>
      ) : (
        <ThemedText type="caption" themeColor="textSecondary">
          {/* Offline, the search waits without failing. */}
          {search.isError || search.isPaused
            ? 'Couldn’t reach Open Library. Try again in a moment.'
            : `No covers found for “${searched}”. Try changing the title or author, or paste an image address.`}
        </ThemedText>
      )}
    </View>
  );
}

/** Through KAMI's signed-in image proxy, like `SharedCover`: on a shared shelf someone else may have typed the address. */
function Preview({ url, onBroken }: { url: string; onBroken: () => void }) {
  const uri = sharedImageUrl(url, API_URL);
  const [authorization, setAuthorization] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    authHeaders()
      .then((h) => live && setAuthorization(h.authorization ?? null))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);

  if (!uri || !authorization) return null;
  return (
    <Image
      source={{ uri, headers: { authorization } }}
      cachePolicy="memory"
      style={StyleSheet.absoluteFill}
      contentFit="cover"
      accessibilityLabel="Cover preview"
      onError={onBroken}
    />
  );
}

const styles = StyleSheet.create({
  stack: { gap: Spacing.two },
  row: { flexDirection: 'row', gap: Spacing.three },
  preview: {
    width: 80,
    height: 120,
    borderRadius: Radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  side: { flex: 1, gap: Spacing.two },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  action: { minHeight: 44 },
  results: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  result: { width: 64, height: 96, borderRadius: Radius.sm, borderWidth: 2, overflow: 'hidden' },
});
