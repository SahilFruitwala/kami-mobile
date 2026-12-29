import { Image } from 'expo-image';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Chip, ChipRow } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useWatchProviders } from '@/hooks/use-shelves';
import { useTheme } from '@/hooks/use-theme';
import { guessCountry, httpUrl } from '@/lib/shelves';

/** Streaming / rent providers for a movie or series, per country (TMDB via the server). */
export function WatchWhere({ tmdbId, kind }: { tmdbId: string; kind: 'movie' | 'tv' }) {
  const theme = useTheme();
  const { data, isPending, isError } = useWatchProviders(tmdbId, kind);
  const [country, setCountry] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);

  if (isPending) return <ActivityIndicator color={theme.textSecondary} style={styles.left} />;
  if (isError || !data?.length) {
    return (
      <ThemedText type="small" themeColor="textSecondary">
        No streaming info available.
      </ThemedText>
    );
  }

  const active = data.find((c) => c.code === (country ?? guessCountry())) ?? data.find((c) => c.code === 'US') ?? data[0];
  const rentOnly = active.streaming.length === 0;
  const list = rentOnly ? active.rent : active.streaming;
  const providerLink = httpUrl(active.link);

  return (
    <View style={styles.watch}>
      <ThemedText type="small" themeColor="textSecondary">
        {list.length ? (rentOnly ? 'Rent or buy on' : 'Stream on') : 'Not streaming here.'}
      </ThemedText>
      <View style={styles.wrap}>
        {list.slice(0, 8).map((p) => (
          <Pressable
            key={p.name}
            accessibilityRole="link"
            accessibilityLabel={p.name}
            disabled={!providerLink}
            onPress={() => providerLink && WebBrowser.openBrowserAsync(providerLink)}
            style={[styles.provider, { borderColor: theme.border, backgroundColor: theme.backgroundElement }]}>
            {p.logo ? <Image source={p.logo} style={styles.providerLogo} /> : null}
            <ThemedText type="caption">{p.name}</ThemedText>
          </Pressable>
        ))}
      </View>
      <Pressable accessibilityRole="button" onPress={() => setPicking((v) => !v)} hitSlop={8}>
        <ThemedText type="small" themeColor="textSecondary">
          {active.name} · <ThemedText type="smallBold" style={{ color: theme.accent }}>{picking ? 'Done' : 'Change'}</ThemedText>
        </ThemedText>
      </Pressable>
      {picking ? (
        <ChipRow flush>
          {data.map((c) => (
            <Chip
              key={c.code}
              label={c.name}
              selected={c.code === active.code}
              onPress={() => {
                setCountry(c.code);
                setPicking(false);
              }}
            />
          ))}
        </ChipRow>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  left: { alignSelf: 'flex-start' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  watch: { gap: Spacing.two },
  provider: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingRight: 10, paddingLeft: 4, paddingVertical: 4, borderRadius: 8, borderWidth: StyleSheet.hairlineWidth },
  providerLogo: { width: 24, height: 24, borderRadius: 6 },
});
