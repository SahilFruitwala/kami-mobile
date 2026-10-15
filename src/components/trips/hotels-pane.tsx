import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Chip, Field, IconButton, Sheet } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { Trip, TripHotel } from '@/lib/api/trips';
import { blankToNull } from '@/lib/format';

import { useBoardActions } from './board-actions';
import { boardStyles as s, SourceLink } from './board-parts';

export function HotelsPane({ trip }: { trip: Trip }) {
  const [editing, setEditing] = useState<TripHotel | 'new' | null>(null);
  return (
    <View style={s.stack}>
      {trip.hotels.length === 0 ? (
        <ThemedText themeColor="textSecondary">Shortlist a few places to stay, then mark the one you book.</ThemedText>
      ) : (
        trip.hotels.map((h) => <HotelCard key={h.id} hotel={h} onEdit={() => setEditing(h)} />)
      )}
      <Button label="Add hotel" icon="add" kind="plain" onPress={() => setEditing('new')} />
      <Sheet visible={editing != null} onClose={() => setEditing(null)} title={editing === 'new' ? 'Add a hotel' : 'Edit hotel'}>
        {editing ? <HotelForm hotel={editing === 'new' ? undefined : editing} onDone={() => setEditing(null)} /> : null}
      </Sheet>
    </View>
  );
}

function HotelCard({ hotel, onEdit }: { hotel: TripHotel; onEdit: () => void }) {
  const theme = useTheme();
  const { updateHotel, removeHotel } = useBoardActions();
  const chosen = hotel.status === 'chosen';
  return (
    <View
      style={[
        styles.card,
        { backgroundColor: theme.backgroundElement, borderColor: chosen ? theme.success : theme.border, borderWidth: chosen ? 1.5 : StyleSheet.hairlineWidth },
      ]}>
      <View style={s.row}>
        <View style={s.flex}>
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
      <View style={s.row}>
        {hotel.url ? <SourceLink url={hotel.url} /> : <View style={s.flex} />}
        <IconButton
          name={chosen ? 'star' : 'star-outline'}
          label={chosen ? 'Unmark as chosen' : 'Mark as chosen'}
          active={chosen}
          onPress={() => updateHotel.mutate({ hotelId: hotel.id, patch: { status: chosen ? 'shortlisted' : 'chosen' } })}
        />
        <IconButton name="create-outline" label="Edit hotel" onPress={onEdit} />
        <IconButton name="trash-outline" label="Remove hotel" color={theme.danger} onPress={() => removeHotel.mutate(hotel.id)} />
      </View>
    </View>
  );
}

function HotelForm({ hotel, onDone }: { hotel?: TripHotel; onDone: () => void }) {
  const { addHotel, updateHotel } = useBoardActions();
  const [name, setName] = useState(hotel?.name ?? '');
  const [area, setArea] = useState(hotel?.area ?? '');
  const [priceNote, setPriceNote] = useState(hotel?.priceNote ?? '');
  const [ratingNote, setRatingNote] = useState(hotel?.ratingNote ?? '');
  const [url, setUrl] = useState(hotel?.url ?? '');
  const [why, setWhy] = useState(hotel?.why ?? '');
  const busy = hotel ? updateHotel.isPending : addHotel.isPending;

  const save = () => {
    if (busy || !name.trim()) return;
    const fields = {
      name: name.trim(),
      area: blankToNull(area),
      url: blankToNull(url),
      priceNote: blankToNull(priceNote),
      ratingNote: blankToNull(ratingNote),
      why: blankToNull(why),
    };
    if (hotel) updateHotel.mutate({ hotelId: hotel.id, patch: fields }, { onSuccess: onDone });
    else addHotel.mutate(fields, { onSuccess: onDone });
  };

  return (
    <>
      <Field placeholder="Name" value={name} onChangeText={setName} maxLength={200} autoCapitalize="words" autoFocus={!hotel} />
      <Field placeholder="Area — e.g. Chiado" value={area} onChangeText={setArea} maxLength={120} autoCapitalize="words" />
      <Field placeholder="Price — e.g. ≈ €150/night" value={priceNote} onChangeText={setPriceNote} maxLength={200} />
      <Field placeholder="Rating — e.g. 9.1 · 800 reviews" value={ratingNote} onChangeText={setRatingNote} maxLength={200} />
      <Field placeholder="Link — https://" value={url} onChangeText={setUrl} keyboardType="url" maxLength={2000} />
      <Field placeholder="Notes" value={why} onChangeText={setWhy} maxLength={1000} multiline autoCapitalize="sentences" style={s.area} />
      <Button label={busy ? 'Saving…' : hotel ? 'Save hotel' : 'Add hotel'} onPress={save} disabled={busy || !name.trim()} />
    </>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: Radius.lg, padding: Spacing.three, gap: Spacing.two },
});
