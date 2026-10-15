import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  tripsApi,
  type NewTripInput,
  type Trip,
  type TripHotelInput,
  type TripHotelPatch,
  type TripItemInput,
  type TripItemPatch,
  type TripPatch,
} from '@/lib/api/trips';
import { serverReady } from '@/lib/server-ready';

export const tripKeys = {
  all: ['trips'] as const,
  list: ['trips', 'list'] as const,
  detail: (id: string) => ['trips', 'detail', id] as const,
  chat: (id: string) => ['trips', 'chat', id] as const,
};

export const useTripsList = () => useQuery({ queryKey: tripKeys.list, queryFn: tripsApi.list, enabled: serverReady });

export const useTrip = (id: string) => useQuery({ queryKey: tripKeys.detail(id), queryFn: () => tripsApi.get(id), enabled: serverReady && !!id });

export const useTripChat = (id: string) =>
  useQuery({ queryKey: tripKeys.chat(id), queryFn: () => tripsApi.chat(id), enabled: serverReady && !!id, staleTime: Infinity });

/** Forget the agent conversation (the board is unchanged). */
export function useClearTripChat(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => tripsApi.clearChat(id),
    onSuccess: () => void qc.invalidateQueries({ queryKey: tripKeys.chat(id) }),
    meta: { errorTitle: 'Could not clear the conversation' },
  });
}

export function useCreateTrip() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: NewTripInput) => tripsApi.create(input),
    onSuccess: (trip) => {
      qc.setQueryData(tripKeys.detail(trip.id), trip);
      void qc.invalidateQueries({ queryKey: tripKeys.list });
    },
    meta: { errorTitle: 'Could not create that trip.' },
  });
}

/** Board writes for one trip. Each returns the whole updated trip, which replaces the cached copy. */
export function useTripActions(tripId: string) {
  const qc = useQueryClient();
  const apply = (trip: Trip) => {
    qc.setQueryData(tripKeys.detail(trip.id), trip);
    void qc.invalidateQueries({ queryKey: tripKeys.list });
  };

  return {
    update: useMutation({ mutationFn: (patch: TripPatch) => tripsApi.update(tripId, patch), onSuccess: apply, meta: { errorTitle: 'Could not update the trip.' } }),
    remove: useMutation({
      mutationFn: () => tripsApi.remove(tripId),
      onSuccess: () => {
        qc.removeQueries({ queryKey: tripKeys.detail(tripId) });
        void qc.invalidateQueries({ queryKey: tripKeys.list });
      },
      meta: { errorTitle: 'Could not delete the trip.' },
    }),
    addHotel: useMutation({ mutationFn: (input: TripHotelInput) => tripsApi.addHotel(tripId, input), onSuccess: apply, meta: { errorTitle: 'Could not add that hotel.' } }),
    updateHotel: useMutation({
      mutationFn: (v: { hotelId: string; patch: TripHotelPatch }) => tripsApi.updateHotel(tripId, v.hotelId, v.patch),
      onSuccess: apply,
      meta: { errorTitle: 'Could not update that hotel.' },
    }),
    removeHotel: useMutation({ mutationFn: (hotelId: string) => tripsApi.removeHotel(tripId, hotelId), onSuccess: apply, meta: { errorTitle: 'Could not remove that hotel.' } }),
    addItem: useMutation({ mutationFn: (input: TripItemInput) => tripsApi.addItem(tripId, input), onSuccess: apply, meta: { errorTitle: 'Could not add that plan.' } }),
    updateItem: useMutation({
      mutationFn: (v: { itemId: string; patch: TripItemPatch }) => tripsApi.updateItem(tripId, v.itemId, v.patch),
      onSuccess: apply,
      meta: { errorTitle: 'Could not update that plan.' },
    }),
    removeItem: useMutation({ mutationFn: (itemId: string) => tripsApi.removeItem(tripId, itemId), onSuccess: apply, meta: { errorTitle: 'Could not remove that plan.' } }),
  };
}
export type TripActions = ReturnType<typeof useTripActions>;
