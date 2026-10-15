import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';

import { DateStepper, DayCount } from '@/components/date-stepper';
import { ThemedText } from '@/components/themed-text';
import { Button, Field, Sheet, type IconName } from '@/components/ui';
import { useTheme } from '@/hooks/use-theme';
import type { Trip } from '@/lib/api/trips';
import { blankToNull } from '@/lib/format';
import { formatRange } from '@/lib/trip-days';

import { useBoardActions } from './board-actions';
import { boardStyles as s, Labelled } from './board-parts';

export function DetailsPane({ trip }: { trip: Trip }) {
  const actions = useBoardActions();
  const [editing, setEditing] = useState(false);

  const remove = () =>
    Alert.alert(`Delete “${trip.title}”?`, 'Its hotels, plans and agent conversation go too.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => actions.remove.mutate(undefined, { onSuccess: () => router.back() }) },
    ]);

  return (
    <View style={s.stack}>
      <View>
        <ThemedText type="title">{trip.title}</ThemedText>
        <ThemedText type="serif" themeColor="textSecondary" style={s.normal}>
          {trip.destination}
        </ThemedText>
      </View>
      <InfoLine icon="calendar-outline" label="When" value={trip.startDate ? formatRange(trip.startDate, trip.dayCount) : `${trip.dayCount} days · dates not set`} />
      <InfoLine icon="people-outline" label="Travellers" value={trip.travelers ? String(trip.travelers) : '—'} />
      <InfoLine icon="wallet-outline" label="Budget" value={trip.budget ?? '—'} />
      {trip.preferences ? (
        <View style={s.stackTight}>
          <ThemedText type="caption" themeColor="textSecondary">
            WHAT YOU LIKE
          </ThemedText>
          <ThemedText type="serif" style={s.normal}>
            {trip.preferences}
          </ThemedText>
        </View>
      ) : null}
      <View style={s.row}>
        <Button label="Edit details" icon="create-outline" kind="plain" onPress={() => setEditing(true)} />
        <Button label="Delete trip" icon="trash-outline" kind="danger" onPress={remove} disabled={actions.remove.isPending} />
      </View>
      <Sheet visible={editing} onClose={() => setEditing(false)} title="Trip details">
        {editing ? <DetailsForm trip={trip} onDone={() => setEditing(false)} /> : null}
      </Sheet>
    </View>
  );
}

function InfoLine({ icon, label, value }: { icon: IconName; label: string; value: string }) {
  const theme = useTheme();
  return (
    <View style={s.row}>
      <Ionicons name={icon} size={18} color={theme.textSecondary} />
      <ThemedText type="small" themeColor="textSecondary" style={styles.label}>
        {label}
      </ThemedText>
      <ThemedText style={s.flex}>{value}</ThemedText>
    </View>
  );
}

function DetailsForm({ trip, onDone }: { trip: Trip; onDone: () => void }) {
  const { update } = useBoardActions();
  const [title, setTitle] = useState(trip.title);
  const [destination, setDestination] = useState(trip.destination);
  const [startDate, setStartDate] = useState(trip.startDate);
  const [days, setDays] = useState(trip.dayCount);
  const [travelers, setTravelers] = useState(trip.travelers ? String(trip.travelers) : '');
  const [budget, setBudget] = useState(trip.budget ?? '');
  const [preferences, setPreferences] = useState(trip.preferences ?? '');
  const busy = update.isPending;

  const save = () => {
    if (busy || !title.trim() || !destination.trim()) return;
    const people = parseInt(travelers, 10);
    update.mutate(
      {
        title: title.trim(),
        destination: destination.trim(),
        startDate,
        dayCount: days,
        travelers: Number.isFinite(people) && people > 0 ? Math.min(20, people) : null,
        budget: blankToNull(budget),
        preferences: blankToNull(preferences),
      },
      { onSuccess: onDone },
    );
  };

  return (
    <>
      <Labelled label="Name">
        <Field value={title} onChangeText={setTitle} maxLength={120} autoCapitalize="sentences" />
      </Labelled>
      <Labelled label="Destination">
        <Field value={destination} onChangeText={setDestination} maxLength={120} autoCapitalize="words" />
      </Labelled>
      <DateStepper label="Starts" value={startDate} onChange={setStartDate} />
      <DayCount value={days} onChange={setDays} />
      <Labelled label="People">
        <Field value={travelers} onChangeText={setTravelers} keyboardType="number-pad" placeholder="2" />
      </Labelled>
      <Labelled label="Budget">
        <Field value={budget} onChangeText={setBudget} maxLength={200} placeholder="Around €150 a night" autoCapitalize="sentences" />
      </Labelled>
      <Labelled label="What you like">
        <Field
          value={preferences}
          onChangeText={setPreferences}
          maxLength={2000}
          multiline
          placeholder="Food, tiles, late starts, no long drives…"
          autoCapitalize="sentences"
          style={s.area}
        />
      </Labelled>
      <Button label={busy ? 'Saving…' : 'Save details'} onPress={save} disabled={busy || !title.trim() || !destination.trim()} />
    </>
  );
}

const styles = StyleSheet.create({
  label: { width: 84 },
});
