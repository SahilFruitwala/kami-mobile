import { Ionicons } from '@expo/vector-icons';
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';

import { DateStepper, DayCount } from '@/components/date-stepper';
import { RequireServer } from '@/components/require-server';
import { ThemedText } from '@/components/themed-text';
import { Button, Empty, Field, IconButton, Sheet } from '@/components/ui';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useCreateTrip, useTripsList } from '@/hooks/use-trips';
import { useTheme } from '@/hooks/use-theme';
import type { TripSummary } from '@/lib/api/trips';
import { serverReady } from '@/lib/server-ready';
import { formatRange } from '@/lib/trip-days';
import { describeError } from '@/lib/api/errors';
import { timeAgo } from '@/lib/format';

export default function TripsScreen() {
  const [creating, setCreating] = useState(false);
  return (
    <>
      <Stack.Screen
        options={{ headerRight: () => (serverReady ? <IconButton name="add-circle-outline" label="New trip" onPress={() => setCreating(true)} /> : null) }}
      />
      <RequireServer what="Trips">
        <Trips onNew={() => setCreating(true)} />
      </RequireServer>
      <NewTrip visible={creating} onClose={() => setCreating(false)} />
    </>
  );
}

function Trips({ onNew }: { onNew: () => void }) {
  const list = useTripsList();
  const trips = list.data ?? [];
  return (
    <FlatList
      data={trips}
      keyExtractor={(t) => t.id}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={trips.length ? styles.list : styles.grow}
      refreshControl={<RefreshControl refreshing={list.isRefetching} onRefresh={() => void list.refetch()} />}
      ListEmptyComponent={
        list.isPending ? (
          <Empty icon="hourglass-outline" title="Loading…" />
        ) : list.error ? (
          <Empty icon="cloud-offline-outline" title="Could not load your trips" hint={describeError(list.error)} />
        ) : (
          <View style={styles.grow}>
            <Empty
              icon="airplane-outline"
              title="No trips yet"
              hint="Start one with just a destination. Dates, hotels and a day-by-day plan can come later, a piece at a time."
            />
            <Button label="Plan a trip" icon="add" onPress={onNew} style={styles.cta} />
          </View>
        )
      }
      renderItem={({ item }) => <TripCard trip={item} />}
    />
  );
}

function TripCard({ trip }: { trip: TripSummary }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push(`/trips/${trip.id}`)}
      style={({ pressed }) => [styles.card, { backgroundColor: theme.backgroundElement, borderColor: theme.border, opacity: pressed ? 0.7 : 1 }]}>
      <ThemedText type="serif">{trip.title}</ThemedText>
      <Line icon="location-outline" text={trip.destination} />
      <Line icon="calendar-outline" text={formatRange(trip.startDate, trip.dayCount)} />
      <Line icon="bed-outline" text={trip.chosenHotel ?? (trip.hotelCount ? `${trip.hotelCount} shortlisted` : 'No hotel yet')} />
      <ThemedText type="caption" themeColor="textSecondary">
        {trip.itemCount} {trip.itemCount === 1 ? 'plan' : 'plans'} · updated {timeAgo(trip.updatedAt) === 'now' ? 'just now' : `${timeAgo(trip.updatedAt)} ago`}
      </ThemedText>
    </Pressable>
  );
}

function Line({ icon, text }: { icon: keyof typeof Ionicons.glyphMap; text: string }) {
  const theme = useTheme();
  return (
    <View style={styles.line}>
      <Ionicons name={icon} size={14} color={theme.textSecondary} />
      <ThemedText type="small" themeColor="textSecondary" numberOfLines={1} style={styles.flex}>
        {text}
      </ThemedText>
    </View>
  );
}

function NewTrip({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const create = useCreateTrip();
  const [destination, setDestination] = useState('');
  const [startDate, setStartDate] = useState<string | null>(null);
  const [days, setDays] = useState(3);

  const submit = () => {
    if (create.isPending || !destination.trim()) return;
    create.mutate(
      { destination: destination.trim(), startDate, dayCount: days },
      {
        onSuccess: (trip) => {
          setDestination('');
          setStartDate(null);
          setDays(3);
          onClose();
          router.push(`/trips/${trip.id}`);
        },
      },
    );
  };

  return (
    <Sheet visible={visible} onClose={onClose} title="New trip">
      <Field placeholder="Destination — e.g. Lisbon, Portugal" value={destination} onChangeText={setDestination} autoCapitalize="words" maxLength={120} autoFocus />
      <DateStepper label="Starts" value={startDate} onChange={setStartDate} />
      <DayCount value={days} onChange={setDays} />
      <Button label={create.isPending ? 'Creating…' : 'Create trip'} onPress={submit} disabled={!destination.trim() || create.isPending} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  grow: { flexGrow: 1, justifyContent: 'center' },
  list: { padding: Spacing.three, gap: Spacing.three, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center' },
  card: { borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, padding: Spacing.three, gap: Spacing.one },
  line: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  cta: { alignSelf: 'center', marginBottom: Spacing.six },
});
