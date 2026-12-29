import * as WebBrowser from 'expo-web-browser';
import { Platform, StyleSheet, Text, View, useColorScheme, type TextInputProps } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Field } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import type { PlaceResult } from '@/lib/api/types';
import type { PlaceTab } from '@/lib/places';

export type PlaceFieldValues = { address: string; cuisine: string; price: string; rating: string };

/** A field with its name above it, for values that don't explain themselves once filled in. */
export function LabeledField({ label, ...props }: TextInputProps & { label: string }) {
  return (
    <View style={styles.labeled}>
      <ThemedText type="caption" themeColor="textSecondary">
        {label}
      </ThemedText>
      <Field accessibilityLabel={label} {...props} />
    </View>
  );
}

/** Address, plus cuisine, price and rating for restaurants. Shared by add and edit (web `PlaceFields`). */
export function PlaceFields({
  tab,
  values,
  onChange,
}: {
  tab: PlaceTab;
  values: Partial<PlaceFieldValues>;
  onChange: (field: keyof PlaceFieldValues, value: string) => void;
}) {
  const field = (name: keyof PlaceFieldValues) => ({ value: values[name] ?? '', onChangeText: (v: string) => onChange(name, v) });
  return (
    <>
      <LabeledField label="Address (optional)" {...field('address')} maxLength={500} placeholder="Street, city" autoCapitalize="words" />
      {tab === 'restaurant' ? (
        <>
          <LabeledField label="Cuisine (optional)" {...field('cuisine')} maxLength={100} placeholder="Ramen, tapas…" autoCapitalize="sentences" />
          <View style={styles.row}>
            <View style={styles.flex}>
              <LabeledField label="Price (optional)" {...field('price')} maxLength={60} placeholder="$$" />
            </View>
            <View style={styles.flex}>
              <LabeledField
                label="Rating out of 5"
                {...field('rating')}
                // Decimal keypads type a comma in many regions; the server takes a dot.
                onChangeText={(v) => onChange('rating', v.replace(',', '.'))}
                keyboardType="decimal-pad"
                maxLength={4}
              />
            </View>
          </View>
        </>
      ) : null}
    </>
  );
}

/**
 * The credit Google requires wherever its place data is shown without a map: this exact text,
 * untranslated, on one line, at 12sp or more, in these colours (so not the theme's).
 * https://developers.google.com/maps/documentation/places/web-service/policies
 */
export function GoogleMapsCredit({ attributions = [] }: { attributions?: PlaceResult['attributions'] }) {
  const dark = useColorScheme() === 'dark';
  const providers = [...new Map(attributions.map((a) => [a.provider, a])).values()];
  return (
    <View style={styles.credit}>
      <Text numberOfLines={1} style={[styles.google, { color: dark ? '#FFFFFF' : '#1F1F1F' }]}>
        Google Maps
      </Text>
      {providers.map(({ provider, uri }) => (
        <ThemedText
          key={provider}
          type="caption"
          themeColor="textSecondary"
          accessibilityRole={uri ? 'link' : undefined}
          onPress={uri ? () => void WebBrowser.openBrowserAsync(uri) : undefined}
          style={uri ? styles.link : undefined}>
          {provider}
        </ThemedText>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  labeled: { gap: Spacing.one },
  row: { flexDirection: 'row', gap: Spacing.two },
  flex: { flex: 1 },
  credit: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: Spacing.two },
  google: { fontSize: 12, lineHeight: 16, fontFamily: Platform.select({ ios: 'Arial', default: 'sans-serif' }) },
  link: { textDecorationLine: 'underline' },
});
