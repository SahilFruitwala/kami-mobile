import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Field } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import type { usePlaceSearch } from '@/hooks/use-shelves';
import { useTheme } from '@/hooks/use-theme';
import type { PlaceResult } from '@/lib/api/types';
import type { PlaceTab } from '@/lib/places';

import { GoogleMapsCredit } from './place-fields';

/** What Google said about a result, on one line. For showing only: none of it may be saved. */
const googleLine = (r: PlaceResult) => [r.kind, r.address].filter(Boolean).join(', ');

/** Find a place on Google Maps. Each search is billed, so it runs only when submitted. */
export function PlaceSearch({
  tab,
  search,
  onPick,
  onManual,
}: {
  tab: PlaceTab;
  search: ReturnType<typeof usePlaceSearch>;
  /** `query` is what the user searched for, which becomes the item's name. */
  onPick: (query: string, place: PlaceResult) => void;
  onManual: (name: string) => void;
}) {
  const theme = useTheme();
  const { data, variables: searched, isPending, isError } = search;
  const [query, setQuery] = useState(searched ?? '');
  const q = query.trim();

  const submit = () => {
    // The same words again only search again after a failure.
    if (q.length < 2 || isPending || (q === searched && !isError)) return;
    search.mutate(q);
  };

  return (
    <>
      <View style={styles.inline}>
        <Field
          autoFocus
          accessibilityLabel={`Search for a ${tab}`}
          placeholder="Name and city"
          value={query}
          onChangeText={setQuery}
          autoCapitalize="words"
          maxLength={200}
          returnKeyType="search"
          onSubmitEditing={submit}
          style={styles.flex}
        />
        <Button label={isPending ? 'Searching…' : 'Search'} onPress={submit} disabled={q.length < 2 || isPending} />
      </View>
      {isPending ? <ActivityIndicator color={theme.textSecondary} style={styles.spinner} /> : null}
      {isError ? (
        <ThemedText type="small" themeColor="danger">
          Lookup failed — try again, or add it manually below.
        </ThemedText>
      ) : null}
      {data?.length === 0 ? (
        <ThemedText type="small" themeColor="textSecondary">
          Nothing found — add it manually below.
        </ThemedText>
      ) : null}
      {data?.length ? (
        <View>
          {data.map((r) => (
            <Pressable
              key={r.placeId}
              accessibilityRole="button"
              onPress={() => onPick(searched ?? q, r)}
              style={({ pressed }) => [styles.result, { borderColor: theme.border, opacity: pressed ? 0.6 : 1 }]}>
              <ThemedText type="smallBold" numberOfLines={1}>
                {r.name}
              </ThemedText>
              {googleLine(r) ? (
                <ThemedText type="caption" themeColor="textSecondary" numberOfLines={1}>
                  {googleLine(r)}
                </ThemedText>
              ) : null}
            </Pressable>
          ))}
          <View style={styles.credit}>
            <GoogleMapsCredit attributions={data.flatMap((r) => r.attributions)} />
          </View>
        </View>
      ) : null}
      <Button label="Add manually" kind="plain" icon="create-outline" onPress={() => onManual(q)} />
    </>
  );
}

/** The Google listing beside the form, so the user can check it is the right one. */
export function PickedPlace({ place }: { place: PlaceResult }) {
  const theme = useTheme();
  return (
    <View style={[styles.picked, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
      <ThemedText type="smallBold">{place.name}</ThemedText>
      {googleLine(place) ? (
        <ThemedText type="small" themeColor="textSecondary">
          {googleLine(place)}
        </ThemedText>
      ) : null}
      <GoogleMapsCredit attributions={place.attributions} />
      <ThemedText type="caption" themeColor="textSecondary">
        Google doesn’t let apps keep its listings, so only the link to this one is saved. Name it in your own words, and add the address if you
        want it on the shelf.
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  inline: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  flex: { flex: 1 },
  spinner: { paddingVertical: Spacing.three },
  result: { minHeight: 52, justifyContent: 'center', paddingVertical: Spacing.two, borderBottomWidth: StyleSheet.hairlineWidth },
  credit: { paddingTop: Spacing.two },
  picked: { padding: Spacing.three, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, gap: Spacing.one },
});
