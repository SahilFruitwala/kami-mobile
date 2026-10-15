import { Ionicons } from '@expo/vector-icons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { RequireServer } from '@/components/require-server';
import { ThemedText } from '@/components/themed-text';
import { BoardActionsProvider } from '@/components/trips/board-actions';
import { DetailsPane } from '@/components/trips/details-pane';
import { HotelsPane } from '@/components/trips/hotels-pane';
import { ItineraryPane } from '@/components/trips/itinerary-pane';
import { Chip, ChipRow, Empty } from '@/components/ui';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useTrip } from '@/hooks/use-trips';
import { useTheme } from '@/hooks/use-theme';
import { describeError } from '@/lib/api/errors';

type Pane = 'details' | 'hotels' | 'itinerary';

/** One trip: Details · Hotels · Itinerary, with the agent a tap away (web `TripBoard`). */
export default function TripScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <RequireServer what="Trips">
      <BoardActionsProvider tripId={id}>
        <Board id={id} />
      </BoardActionsProvider>
    </RequireServer>
  );
}

function Board({ id }: { id: string }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const query = useTrip(id);
  const [pane, setPane] = useState<Pane>('itinerary');

  if (query.isPending) return <Empty icon="hourglass-outline" title="Loading…" />;
  if (query.error || !query.data) return <Empty icon="cloud-offline-outline" title="Could not load this trip" hint={query.error ? describeError(query.error) : undefined} />;
  const trip = query.data;

  return (
    <View style={styles.flex}>
      <Stack.Screen options={{ title: trip.title }} />
      <ChipRow>
        <Chip label="Itinerary" selected={pane === 'itinerary'} onPress={() => setPane('itinerary')} />
        <Chip label={`Hotels${trip.hotels.length ? ` · ${trip.hotels.length}` : ''}`} selected={pane === 'hotels'} onPress={() => setPane('hotels')} />
        <Chip label="Details" selected={pane === 'details'} onPress={() => setPane('details')} />
      </ChipRow>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 96 }]}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} />}>
        {pane === 'details' ? <DetailsPane trip={trip} /> : null}
        {pane === 'hotels' ? <HotelsPane trip={trip} /> : null}
        {pane === 'itinerary' ? <ItineraryPane trip={trip} /> : null}
      </ScrollView>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Ask the trip agent"
        onPress={() => router.push(`/trips/${trip.id}/chat`)}
        style={({ pressed }) => [styles.fab, { backgroundColor: theme.accent, bottom: insets.bottom + Spacing.three, opacity: pressed ? 0.8 : 1 }]}>
        <Ionicons name="sparkles" size={18} color={theme.onAccent} />
        <ThemedText type="smallBold" style={{ color: theme.onAccent }}>
          Ask the agent
        </ThemedText>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: Spacing.three, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center' },
  fab: {
    position: 'absolute',
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.four,
    paddingVertical: 14,
    borderRadius: 999,
    boxShadow: '0 4px 8px rgba(0, 0, 0, 0.15)',
  },
});
