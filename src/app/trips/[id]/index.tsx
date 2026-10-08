import { Ionicons } from '@expo/vector-icons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useState, type ReactNode } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DateStepper, DayCount } from '@/components/date-stepper';
import { ThemedText } from '@/components/themed-text';
import { Button, Chip, ChipRow, Empty, Field, IconButton, NeedsAccount, Sheet, type IconName } from '@/components/ui';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useTrip, useTripActions, type TripActions } from '@/hooks/use-trips';
import { useTheme } from '@/hooks/use-theme';
import type { Trip, TripHotel, TripItem, TripSlot } from '@/lib/api/trips';
import { serverReady } from '@/lib/server-ready';
import { dayDate, formatDay, formatRange, groupByDay, SLOT_ORDER } from '@/lib/trip-days';

const SLOT_LABEL: Record<TripSlot, string> = { morning: 'Morning', afternoon: 'Afternoon', evening: 'Evening', night: 'Night' };
type Pane = 'details' | 'hotels' | 'itinerary';

/** "" → null so cleared fields clear on the server. */
const orNull = (v: string) => v.trim() || null;

/** One trip: Details · Hotels · Itinerary, with the agent a tap away (web `TripBoard`). */
export default function TripScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  if (!serverReady) return <NeedsAccount what="Trips" />;
  return <Board id={id} />;
}

function Board({ id }: { id: string }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const query = useTrip(id);
  const actions = useTripActions(id);
  const [pane, setPane] = useState<Pane>('itinerary');

  if (query.isPending) return <Empty icon="hourglass-outline" title="Loading…" />;
  if (query.error || !query.data) return <Empty icon="cloud-offline-outline" title="Could not load this trip" hint={query.error?.message} />;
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
        {pane === 'details' ? <Details trip={trip} actions={actions} /> : null}
        {pane === 'hotels' ? <Hotels trip={trip} actions={actions} /> : null}
        {pane === 'itinerary' ? <Itinerary trip={trip} actions={actions} /> : null}
      </ScrollView>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Ask the trip agent"
        onPress={() => router.push(`/trips/${trip.id}/chat`)}
        style={({ pressed }) => [styles.fab, { backgroundColor: theme.accent, bottom: insets.bottom + Spacing.three, opacity: pressed ? 0.8 : 1 }]}>
        <Ionicons name="sparkles" size={18} color="#fff" />
        <ThemedText type="smallBold" style={styles.fabText}>
          Ask the agent
        </ThemedText>
      </Pressable>
    </View>
  );
}

/* ---------- details ---------- */

function Details({ trip, actions }: { trip: Trip; actions: TripActions }) {
  const [editing, setEditing] = useState(false);

  const remove = () =>
    Alert.alert(`Delete “${trip.title}”?`, 'Its hotels, plans and agent conversation go too.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => actions.remove.mutate(undefined, { onSuccess: () => router.back() }) },
    ]);

  return (
    <View style={styles.stack}>
      <View>
        <ThemedText type="title">{trip.title}</ThemedText>
        <ThemedText type="serif" themeColor="textSecondary" style={styles.normal}>
          {trip.destination}
        </ThemedText>
      </View>
      <InfoLine icon="calendar-outline" label="When" value={trip.startDate ? formatRange(trip.startDate, trip.dayCount) : `${trip.dayCount} days · dates not set`} />
      <InfoLine icon="people-outline" label="Travellers" value={trip.travelers ? String(trip.travelers) : '—'} />
      <InfoLine icon="wallet-outline" label="Budget" value={trip.budget ?? '—'} />
      {trip.preferences ? (
        <View style={styles.stackTight}>
          <ThemedText type="caption" themeColor="textSecondary">
            WHAT YOU LIKE
          </ThemedText>
          <ThemedText type="serif" style={styles.normal}>
            {trip.preferences}
          </ThemedText>
        </View>
      ) : null}
      <View style={styles.row}>
        <Button label="Edit details" icon="create-outline" kind="plain" onPress={() => setEditing(true)} />
        <Button label="Delete trip" icon="trash-outline" kind="danger" onPress={remove} disabled={actions.remove.isPending} />
      </View>
      <DetailsSheet visible={editing} trip={trip} actions={actions} onClose={() => setEditing(false)} />
    </View>
  );
}

function InfoLine({ icon, label, value }: { icon: IconName; label: string; value: string }) {
  const theme = useTheme();
  return (
    <View style={styles.row}>
      <Ionicons name={icon} size={18} color={theme.textSecondary} />
      <ThemedText type="small" themeColor="textSecondary" style={styles.label}>
        {label}
      </ThemedText>
      <ThemedText style={styles.flex}>{value}</ThemedText>
    </View>
  );
}

function DetailsSheet({ visible, trip, actions, onClose }: { visible: boolean; trip: Trip; actions: TripActions; onClose: () => void }) {
  return (
    <Sheet visible={visible} onClose={onClose} title="Trip details">
      {visible ? <DetailsForm trip={trip} actions={actions} onDone={onClose} /> : null}
    </Sheet>
  );
}

function DetailsForm({ trip, actions, onDone }: { trip: Trip; actions: TripActions; onDone: () => void }) {
  const [title, setTitle] = useState(trip.title);
  const [destination, setDestination] = useState(trip.destination);
  const [startDate, setStartDate] = useState(trip.startDate);
  const [days, setDays] = useState(trip.dayCount);
  const [travelers, setTravelers] = useState(trip.travelers ? String(trip.travelers) : '');
  const [budget, setBudget] = useState(trip.budget ?? '');
  const [preferences, setPreferences] = useState(trip.preferences ?? '');
  const busy = actions.update.isPending;

  const save = () => {
    if (busy || !title.trim() || !destination.trim()) return;
    const people = parseInt(travelers, 10);
    actions.update.mutate(
      {
        title: title.trim(),
        destination: destination.trim(),
        startDate,
        dayCount: days,
        travelers: Number.isFinite(people) && people > 0 ? Math.min(20, people) : null,
        budget: orNull(budget),
        preferences: orNull(preferences),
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
          style={styles.area}
        />
      </Labelled>
      <Button label={busy ? 'Saving…' : 'Save details'} onPress={save} disabled={busy || !title.trim() || !destination.trim()} />
    </>
  );
}

function Labelled({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={styles.stackTight}>
      <ThemedText type="caption" themeColor="textSecondary">
        {label.toUpperCase()}
      </ThemedText>
      {children}
    </View>
  );
}

/* ---------- hotels ---------- */

function Hotels({ trip, actions }: { trip: Trip; actions: TripActions }) {
  const [editing, setEditing] = useState<TripHotel | 'new' | null>(null);
  return (
    <View style={styles.stack}>
      {trip.hotels.length === 0 ? (
        <ThemedText themeColor="textSecondary">Shortlist a few places to stay, then mark the one you book.</ThemedText>
      ) : (
        trip.hotels.map((h) => <HotelCard key={h.id} hotel={h} actions={actions} onEdit={() => setEditing(h)} />)
      )}
      <Button label="Add hotel" icon="add" kind="plain" onPress={() => setEditing('new')} />
      <Sheet visible={editing != null} onClose={() => setEditing(null)} title={editing === 'new' ? 'Add a hotel' : 'Edit hotel'}>
        {editing ? <HotelForm hotel={editing === 'new' ? undefined : editing} actions={actions} onDone={() => setEditing(null)} /> : null}
      </Sheet>
    </View>
  );
}

function HotelCard({ hotel, actions, onEdit }: { hotel: TripHotel; actions: TripActions; onEdit: () => void }) {
  const theme = useTheme();
  const chosen = hotel.status === 'chosen';
  return (
    <View
      style={[
        styles.card,
        { backgroundColor: theme.backgroundElement, borderColor: chosen ? '#6E7D6A' : theme.border, borderWidth: chosen ? 1.5 : StyleSheet.hairlineWidth },
      ]}>
      <View style={styles.row}>
        <View style={styles.flex}>
          <ThemedText type="smallBold">{hotel.name}</ThemedText>
          {hotel.area ? (
            <ThemedText type="caption" themeColor="textSecondary">
              {hotel.area}
            </ThemedText>
          ) : null}
        </View>
        {chosen ? <Chip label="Chosen" selected /> : null}
      </View>
      {hotel.priceNote || hotel.ratingNote ? (
        <ThemedText type="small" themeColor="textSecondary">
          {[hotel.priceNote, hotel.ratingNote].filter(Boolean).join(' · ')}
        </ThemedText>
      ) : null}
      {hotel.why ? <ThemedText type="small">{hotel.why}</ThemedText> : null}
      <View style={styles.row}>
        {hotel.url ? <SourceLink url={hotel.url} /> : <View style={styles.flex} />}
        <IconButton
          name={chosen ? 'star' : 'star-outline'}
          label={chosen ? 'Unmark as chosen' : 'Mark as chosen'}
          color={chosen ? theme.accent : theme.text}
          onPress={() => actions.updateHotel.mutate({ hotelId: hotel.id, patch: { status: chosen ? 'shortlisted' : 'chosen' } })}
        />
        <IconButton name="create-outline" label="Edit hotel" onPress={onEdit} />
        <IconButton name="trash-outline" label="Remove hotel" color={theme.danger} onPress={() => actions.removeHotel.mutate(hotel.id)} />
      </View>
    </View>
  );
}

function HotelForm({ hotel, actions, onDone }: { hotel?: TripHotel; actions: TripActions; onDone: () => void }) {
  const [name, setName] = useState(hotel?.name ?? '');
  const [area, setArea] = useState(hotel?.area ?? '');
  const [priceNote, setPriceNote] = useState(hotel?.priceNote ?? '');
  const [ratingNote, setRatingNote] = useState(hotel?.ratingNote ?? '');
  const [url, setUrl] = useState(hotel?.url ?? '');
  const [why, setWhy] = useState(hotel?.why ?? '');
  const busy = hotel ? actions.updateHotel.isPending : actions.addHotel.isPending;

  const save = () => {
    if (busy || !name.trim()) return;
    const fields = { name: name.trim(), area: orNull(area), url: orNull(url), priceNote: orNull(priceNote), ratingNote: orNull(ratingNote), why: orNull(why) };
    if (hotel) actions.updateHotel.mutate({ hotelId: hotel.id, patch: fields }, { onSuccess: onDone });
    else actions.addHotel.mutate(fields, { onSuccess: onDone });
  };

  return (
    <>
      <Field placeholder="Name" value={name} onChangeText={setName} maxLength={200} autoCapitalize="words" autoFocus={!hotel} />
      <Field placeholder="Area — e.g. Chiado" value={area} onChangeText={setArea} maxLength={120} autoCapitalize="words" />
      <Field placeholder="Price — e.g. ≈ €150/night" value={priceNote} onChangeText={setPriceNote} maxLength={200} />
      <Field placeholder="Rating — e.g. 9.1 · 800 reviews" value={ratingNote} onChangeText={setRatingNote} maxLength={200} />
      <Field placeholder="Link — https://" value={url} onChangeText={setUrl} keyboardType="url" maxLength={2000} />
      <Field placeholder="Notes" value={why} onChangeText={setWhy} maxLength={1000} multiline autoCapitalize="sentences" style={styles.area} />
      <Button label={busy ? 'Saving…' : hotel ? 'Save hotel' : 'Add hotel'} onPress={save} disabled={busy || !name.trim()} />
    </>
  );
}

/* ---------- itinerary ---------- */

function Itinerary({ trip, actions }: { trip: Trip; actions: TripActions }) {
  const days = groupByDay(trip.items, trip.dayCount);
  const [editing, setEditing] = useState<{ day: number; item?: TripItem } | null>(null);

  return (
    <View style={styles.stack}>
      <ThemedText type="small" themeColor="textSecondary">
        {formatRange(trip.startDate, trip.dayCount)}
      </ThemedText>
      {days.map((items, index) => (
        <Day key={index} trip={trip} index={index} items={items} actions={actions} onAdd={() => setEditing({ day: index })} onEdit={(item) => setEditing({ day: item.dayIndex, item })} />
      ))}
      <Sheet visible={editing != null} onClose={() => setEditing(null)} title={editing?.item ? 'Edit plan' : 'Add a plan'}>
        {editing ? <ItemForm trip={trip} dayIndex={editing.day} item={editing.item} actions={actions} onDone={() => setEditing(null)} /> : null}
      </Sheet>
    </View>
  );
}

function Day({
  trip,
  index,
  items,
  actions,
  onAdd,
  onEdit,
}: {
  trip: Trip;
  index: number;
  items: TripItem[];
  actions: TripActions;
  onAdd: () => void;
  onEdit: (item: TripItem) => void;
}) {
  const theme = useTheme();
  const date = dayDate(trip.startDate, index);
  return (
    <View style={[styles.day, { borderColor: theme.border }]}>
      <View style={[styles.dayHead, { backgroundColor: theme.backgroundElement, borderBottomColor: theme.border }]}>
        <ThemedText type="smallBold" style={styles.flex}>
          Day {index + 1}
          {date ? <ThemedText type="small" themeColor="textSecondary">{`  ·  ${formatDay(date)}`}</ThemedText> : null}
        </ThemedText>
        <Pressable accessibilityRole="button" accessibilityLabel={`Add a plan to day ${index + 1}`} onPress={onAdd} hitSlop={8} style={styles.row}>
          <Ionicons name="add" size={16} color={theme.accent} />
          <ThemedText type="smallBold" style={{ color: theme.accent }}>
            Add plan
          </ThemedText>
        </Pressable>
      </View>
      {items.length === 0 ? (
        <ThemedText type="small" themeColor="textSecondary" style={styles.dayEmpty}>
          Nothing planned yet.
        </ThemedText>
      ) : (
        items.map((item) => (
          <View key={item.id} style={[styles.item, { borderTopColor: theme.border }]}>
            <ThemedText type="caption" themeColor="textSecondary" style={styles.slot}>
              {SLOT_LABEL[item.slot].toUpperCase()}
            </ThemedText>
            <View style={styles.flex}>
              <Pressable accessibilityRole="button" accessibilityHint="Edit this plan" onPress={() => onEdit(item)} style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
                <ThemedText type="smallBold">{item.title}</ThemedText>
                {item.place ? (
                  <ThemedText type="small" themeColor="textSecondary">
                    {item.place}
                  </ThemedText>
                ) : null}
                {item.notes ? <ThemedText type="small">{item.notes}</ThemedText> : null}
              </Pressable>
              {item.url ? <SourceLink url={item.url} /> : null}
            </View>
            <IconButton name="trash-outline" label="Remove plan" color={theme.textSecondary} onPress={() => actions.removeItem.mutate(item.id)} />
          </View>
        ))
      )}
    </View>
  );
}

function ItemForm({ trip, dayIndex, item, actions, onDone }: { trip: Trip; dayIndex: number; item?: TripItem; actions: TripActions; onDone: () => void }) {
  const [day, setDay] = useState(dayIndex);
  const [slot, setSlot] = useState<TripSlot>(item?.slot ?? 'morning');
  const [title, setTitle] = useState(item?.title ?? '');
  const [place, setPlace] = useState(item?.place ?? '');
  const [url, setUrl] = useState(item?.url ?? '');
  const [notes, setNotes] = useState(item?.notes ?? '');
  const busy = item ? actions.updateItem.isPending : actions.addItem.isPending;

  const save = () => {
    if (busy || !title.trim()) return;
    const fields = { dayIndex: day, slot, title: title.trim(), place: orNull(place), url: orNull(url), notes: orNull(notes) };
    if (item) actions.updateItem.mutate({ itemId: item.id, patch: fields }, { onSuccess: onDone });
    else actions.addItem.mutate(fields, { onSuccess: onDone });
  };

  return (
    <>
      {item ? (
        <ChipRow>
          {Array.from({ length: trip.dayCount }, (_, i) => {
            const date = dayDate(trip.startDate, i);
            return <Chip key={i} label={date ? `Day ${i + 1} · ${formatDay(date)}` : `Day ${i + 1}`} selected={day === i} onPress={() => setDay(i)} />;
          })}
        </ChipRow>
      ) : null}
      <View style={styles.wrap}>
        {SLOT_ORDER.map((s) => (
          <Chip key={s} label={SLOT_LABEL[s]} selected={slot === s} onPress={() => setSlot(s)} />
        ))}
      </View>
      <Field placeholder="Plan — e.g. National Tile Museum" value={title} onChangeText={setTitle} maxLength={200} autoCapitalize="sentences" autoFocus={!item} />
      <Field placeholder="Place" value={place} onChangeText={setPlace} maxLength={200} autoCapitalize="words" />
      <Field placeholder="Link — https://" value={url} onChangeText={setUrl} keyboardType="url" maxLength={2000} />
      <Field placeholder="Notes" value={notes} onChangeText={setNotes} maxLength={2000} multiline autoCapitalize="sentences" style={styles.area} />
      <Button label={busy ? 'Saving…' : item ? 'Save plan' : 'Add plan'} onPress={save} disabled={busy || !title.trim()} />
    </>
  );
}

function SourceLink({ url }: { url: string }) {
  const theme = useTheme();
  let host = url;
  try {
    host = new URL(url).hostname.replace(/^www\./, '');
  } catch {
    // validated server-side; show it raw
  }
  return (
    <Pressable accessibilityRole="link" onPress={() => /^https?:\/\//i.test(url) && WebBrowser.openBrowserAsync(url)} style={[styles.row, styles.flex]} hitSlop={6}>
      <Ionicons name="open-outline" size={13} color={theme.accent} />
      <ThemedText type="caption" style={{ color: theme.accent }} numberOfLines={1}>
        {host}
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  normal: { fontWeight: '400' },
  content: { padding: Spacing.three, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center' },
  stack: { gap: Spacing.three },
  stackTight: { gap: Spacing.one },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  label: { width: 84 },
  area: { minHeight: 80, textAlignVertical: 'top' },
  card: { borderRadius: 12, padding: Spacing.three, gap: Spacing.two },
  day: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, overflow: 'hidden' },
  dayHead: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: Spacing.three, paddingVertical: Spacing.two, borderBottomWidth: StyleSheet.hairlineWidth },
  dayEmpty: { padding: Spacing.three },
  item: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.three, padding: Spacing.three, borderTopWidth: StyleSheet.hairlineWidth, marginTop: -StyleSheet.hairlineWidth },
  slot: { width: 72, paddingTop: 3 },
  fab: {
    position: 'absolute',
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.four,
    paddingVertical: 14,
    borderRadius: 999,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  fabText: { color: '#fff' },
});
