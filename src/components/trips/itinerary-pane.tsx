import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Chip, ChipRow, Field, IconButton, Sheet } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { Trip, TripItem, TripSlot } from '@/lib/api/trips';
import { blankToNull } from '@/lib/format';
import { dayDate, formatDay, formatRange, groupByDay, SLOT_ORDER } from '@/lib/trip-days';

import { useBoardActions } from './board-actions';
import { boardStyles as s, SourceLink } from './board-parts';

const SLOT_LABEL: Record<TripSlot, string> = { morning: 'Morning', afternoon: 'Afternoon', evening: 'Evening', night: 'Night' };

export function ItineraryPane({ trip }: { trip: Trip }) {
  const days = groupByDay(trip.items, trip.dayCount);
  const [editing, setEditing] = useState<{ day: number; item?: TripItem } | null>(null);

  return (
    <View style={s.stack}>
      <ThemedText type="small" themeColor="textSecondary">
        {formatRange(trip.startDate, trip.dayCount)}
      </ThemedText>
      {days.map((items, index) => (
        <Day
          key={index}
          startDate={trip.startDate}
          index={index}
          items={items}
          onAdd={() => setEditing({ day: index })}
          onEdit={(item) => setEditing({ day: item.dayIndex, item })}
        />
      ))}
      <Sheet visible={editing != null} onClose={() => setEditing(null)} title={editing?.item ? 'Edit plan' : 'Add a plan'}>
        {editing ? <ItemForm trip={trip} dayIndex={editing.day} item={editing.item} onDone={() => setEditing(null)} /> : null}
      </Sheet>
    </View>
  );
}

type DayProps = {
  startDate: string | null;
  index: number;
  items: TripItem[];
  onAdd: () => void;
  onEdit: (item: TripItem) => void;
};

function Day({ startDate, index, items, onAdd, onEdit }: DayProps) {
  const theme = useTheme();
  const { removeItem } = useBoardActions();
  const date = dayDate(startDate, index);
  return (
    <View style={[styles.day, { borderColor: theme.border }]}>
      <View style={[styles.dayHead, { backgroundColor: theme.backgroundElement, borderBottomColor: theme.border }]}>
        <ThemedText type="smallBold" style={s.flex}>
          Day {index + 1}
          {date ? <ThemedText type="small" themeColor="textSecondary">{`  ·  ${formatDay(date)}`}</ThemedText> : null}
        </ThemedText>
        <Pressable accessibilityRole="button" accessibilityLabel={`Add a plan to day ${index + 1}`} onPress={onAdd} hitSlop={8} style={s.row}>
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
            <View style={s.flex}>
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
            <IconButton name="trash-outline" label="Remove plan" color={theme.textSecondary} onPress={() => removeItem.mutate(item.id)} />
          </View>
        ))
      )}
    </View>
  );
}

function ItemForm({ trip, dayIndex, item, onDone }: { trip: Trip; dayIndex: number; item?: TripItem; onDone: () => void }) {
  const { addItem, updateItem } = useBoardActions();
  const [day, setDay] = useState(dayIndex);
  const [slot, setSlot] = useState<TripSlot>(item?.slot ?? 'morning');
  const [title, setTitle] = useState(item?.title ?? '');
  const [place, setPlace] = useState(item?.place ?? '');
  const [url, setUrl] = useState(item?.url ?? '');
  const [notes, setNotes] = useState(item?.notes ?? '');
  const busy = item ? updateItem.isPending : addItem.isPending;

  const save = () => {
    if (busy || !title.trim()) return;
    const fields = { dayIndex: day, slot, title: title.trim(), place: blankToNull(place), url: blankToNull(url), notes: blankToNull(notes) };
    if (item) updateItem.mutate({ itemId: item.id, patch: fields }, { onSuccess: onDone });
    else addItem.mutate(fields, { onSuccess: onDone });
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
      <View style={s.wrap}>
        {SLOT_ORDER.map((sl) => (
          <Chip key={sl} label={SLOT_LABEL[sl]} selected={slot === sl} onPress={() => setSlot(sl)} />
        ))}
      </View>
      <Field placeholder="Plan — e.g. National Tile Museum" value={title} onChangeText={setTitle} maxLength={200} autoCapitalize="sentences" autoFocus={!item} />
      <Field placeholder="Place" value={place} onChangeText={setPlace} maxLength={200} autoCapitalize="words" />
      <Field placeholder="Link — https://" value={url} onChangeText={setUrl} keyboardType="url" maxLength={2000} />
      <Field placeholder="Notes" value={notes} onChangeText={setNotes} maxLength={2000} multiline autoCapitalize="sentences" style={s.area} />
      <Button label={busy ? 'Saving…' : item ? 'Save plan' : 'Add plan'} onPress={save} disabled={busy || !title.trim()} />
    </>
  );
}

const styles = StyleSheet.create({
  day: { borderWidth: StyleSheet.hairlineWidth, borderRadius: Radius.lg, overflow: 'hidden' },
  dayHead: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: Spacing.three, paddingVertical: Spacing.two, borderBottomWidth: StyleSheet.hairlineWidth },
  dayEmpty: { padding: Spacing.three },
  item: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.three, padding: Spacing.three, borderTopWidth: StyleSheet.hairlineWidth, marginTop: -StyleSheet.hairlineWidth },
  slot: { width: 72, paddingTop: 3 },
});
