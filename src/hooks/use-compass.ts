import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { Alert } from 'react-native';

import { showToast } from '@/components/toast';
import { compassApi, type CompassSnapshot, type GoalInput, type HabitInput, type HabitPatch, type RetroInput, type ReviewInput } from '@/lib/api/compass';
import { describeError } from '@/lib/api/errors';
import type { IsoDay } from '@/lib/compass/dates';
import { buildModel, withLog } from '@/lib/compass/model';
import { serverReady } from '@/lib/server-ready';

export const compassKeys = {
  all: ['compass'] as const,
  quarter: (id: string) => ['compass', 'quarter', id] as const,
  year: (year: number) => ['compass', 'year', year] as const,
  /** Deliberately not under `all`: a check-in shouldn't look everything up again. */
  reviewPack: ['compass-review-pack'] as const,
};
const KEY = compassKeys.all;
const LOG_KEY = ['compass-log'] as const;

export const deviceZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
};

/**
 * The snapshot plus everything derived from it. "Today" always comes from the server in the user's
 * saved timezone; the device zone is saved once if it differs, so a trip across zones moves the day.
 */
export function useCompass() {
  const client = useQueryClient();
  const query = useQuery({ queryKey: KEY, queryFn: compassApi.get, enabled: serverReady, staleTime: 30_000 });
  const synced = useRef(false);

  useEffect(() => {
    const snap = query.data;
    if (!snap || synced.current) return;
    synced.current = true;
    const zone = deviceZone();
    if (snap.timezone !== zone) {
      void compassApi
        .settings({ timezone: zone })
        .then(() => client.invalidateQueries({ queryKey: KEY }))
        .catch(() => undefined);
    }
  }, [query.data, client]);

  const model = useMemo(() => (query.data ? buildModel(query.data) : null), [query.data]);
  return { ...query, model };
}

/** Tick, untick or set an amount. Updates at once; a failed save is undone with a toast. */
export function useLogHabit() {
  const client = useQueryClient();
  return useMutation({
    mutationKey: LOG_KEY,
    mutationFn: (v: { habitId: string; day: IsoDay; value: number }) => compassApi.log(v),
    onMutate: async (v) => {
      await client.cancelQueries({ queryKey: KEY });
      const prev = client.getQueryData<CompassSnapshot>(KEY);
      if (prev) client.setQueryData(KEY, withLog(prev, v.habitId, v.day, v.value));
      return { prev };
    },
    onError: (err, _v, ctx) => {
      if (ctx?.prev) client.setQueryData(KEY, ctx.prev);
      showToast(describeError(err, "Couldn't save that check-in. It's been undone."));
    },
    // Linked reading can add to a day on the server; settle on its numbers. With several ticks in a
    // row, only after the last: an earlier answer would briefly untick the ones still being saved.
    onSettled: () => {
      if (client.isMutating({ mutationKey: LOG_KEY }) === 1) void client.invalidateQueries({ queryKey: KEY });
    },
  });
}

const fail = (title: string) => (err: unknown) => Alert.alert(title, describeError(err));

export function useCompassActions() {
  const client = useQueryClient();
  const refresh = () => client.invalidateQueries({ queryKey: KEY });
  return {
    createGoal: useMutation({ mutationFn: (input: GoalInput) => compassApi.createGoal(input), onSuccess: refresh, onError: fail("Couldn't create that goal") }),
    updateGoal: useMutation({
      mutationFn: ({ id, input }: { id: string; input: GoalInput }) => compassApi.updateGoal(id, input),
      onSuccess: refresh,
      onError: fail("Couldn't save the goal"),
    }),
    dropGoal: useMutation({ mutationFn: (id: string) => compassApi.dropGoal(id), onSuccess: refresh, onError: fail("Couldn't drop the goal") }),
    setMilestone: useMutation({
      mutationFn: ({ id, done }: { id: string; done: boolean }) => compassApi.setMilestone(id, done),
      onMutate: ({ id, done }) => {
        const prev = client.getQueryData<CompassSnapshot>(KEY);
        if (prev) {
          client.setQueryData<CompassSnapshot>(KEY, {
            ...prev,
            goals: prev.goals.map((g) => ({ ...g, milestones: g.milestones.map((m) => (m.id === id ? { ...m, done } : m)) })),
          });
        }
        return { prev };
      },
      onError: (err, _v, ctx) => {
        if (ctx?.prev) client.setQueryData(KEY, ctx.prev);
        showToast(describeError(err, "Couldn't update the milestone."));
      },
      onSettled: refresh,
    }),
    createHabit: useMutation({ mutationFn: (input: HabitInput) => compassApi.createHabit(input), onSuccess: refresh, onError: fail("Couldn't add that habit") }),
    updateHabit: useMutation({
      mutationFn: ({ id, patch }: { id: string; patch: HabitPatch }) => compassApi.updateHabit(id, patch),
      onSuccess: refresh,
      onError: fail("Couldn't save the habit"),
    }),
    deleteHabit: useMutation({ mutationFn: (id: string) => compassApi.deleteHabit(id), onSuccess: refresh, onError: fail("Couldn't delete the habit") }),
  };
}

/** A past quarter, or the next one while planning is open. */
export function useQuarter(id: string) {
  return useQuery({ queryKey: compassKeys.quarter(id), queryFn: () => compassApi.quarter(id), enabled: serverReady, retry: false });
}

/** One year, or nothing asked while `year` is not known yet. */
export function useYear(year: number | null) {
  return useQuery({ queryKey: compassKeys.year(year ?? 0), queryFn: () => compassApi.year(year!), enabled: serverReady && year !== null });
}

export function useSaveReview() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: ReviewInput) => compassApi.saveReview(input),
    onSuccess: () => client.invalidateQueries({ queryKey: KEY }),
    onError: (err) => showToast(describeError(err, "Couldn't save your review.")),
  });
}

/**
 * The week whose review is open, for a link into Compass. Offered from Friday to Tuesday, and only
 * once there is a goal or a habit. Null too while Compass loads, or if it can't.
 */
export function useOpenReviewWeek(): IsoDay | null {
  const { data } = useQuery({
    queryKey: KEY,
    queryFn: compassApi.get,
    enabled: serverReady,
    staleTime: 30_000,
    select: (snap) => (snap.goals.length || snap.habits.length ? snap.rhythm.reviewWeek : null),
  });
  return data ?? null;
}

/**
 * What the weekly review suggests looking at. Quiet if it fails (or the server predates it): the
 * review works without it. Looks again on returning to the screen, since tabs stay mounted.
 */
export function useReviewPack() {
  const client = useQueryClient();
  useFocusEffect(
    useCallback(() => {
      void client.refetchQueries({ queryKey: compassKeys.reviewPack, stale: true }, { cancelRefetch: false });
    }, [client]),
  );
  return useQuery({ queryKey: compassKeys.reviewPack, queryFn: compassApi.reviewPack, enabled: serverReady, retry: false, staleTime: 10_000 });
}

export function useCloseQuarter() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: RetroInput) => compassApi.closeQuarter(input),
    onSuccess: () => client.invalidateQueries({ queryKey: KEY }),
    onError: fail("Couldn't close the quarter"),
  });
}

export function useSetWeekStart() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (weekStart: 0 | 1) => compassApi.settings({ weekStart }),
    onSuccess: () => client.invalidateQueries({ queryKey: KEY }),
    onError: fail("Couldn't change the week start"),
  });
}
