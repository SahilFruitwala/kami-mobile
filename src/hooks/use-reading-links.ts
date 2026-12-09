import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Alert } from 'react-native';

import { compassKeys } from '@/hooks/use-compass';
import { describeError } from '@/lib/api/errors';
import { readingLinksApi, type LinkEvent, type LinkInput, type LinkMode, type LinkOutcome } from '@/lib/api/reading-links';
import { describeNotice, type LinkNotice } from '@/lib/reading-links';
import { storage } from '@/lib/storage';

export const linkKeys = {
  all: ['reading-links'] as const,
  habit: (id: string) => [...linkKeys.all, 'habit', id] as const,
  book: (id: string) => [...linkKeys.all, 'book', id] as const,
  suggestions: (id: string) => [...linkKeys.all, 'suggestions', id] as const,
  notices: (id: string) => ['reading-link-notices', id] as const,
};

/** The habits and milestones a book is linked to. */
export { describeNotice, type LinkNotice };

export const useBookLinks = (bookId: string) => useQuery({ queryKey: linkKeys.book(bookId), queryFn: () => readingLinksApi.forBook(bookId) });

const DISMISSED_KEY = 'kami:link-suggestions-dismissed';
const readDismissed = (): string[] => {
  try {
    const parsed: unknown = JSON.parse(storage.getItem(DISMISSED_KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
};

/** Habits a finished book fed, offered for this book. "Not now" is remembered on this device. */
export function useLinkSuggestions(bookId: string) {
  const query = useQuery({ queryKey: linkKeys.suggestions(bookId), queryFn: () => readingLinksApi.suggestions(bookId) });
  const [dismissed, setDismissed] = useState<string[]>(readDismissed);
  const key = (habitId: string) => `${bookId}:${habitId}`;
  return {
    suggestions: (query.data ?? []).filter((s) => !dismissed.includes(key(s.habitId))),
    dismiss: (habitId: string) => {
      const next = [...dismissed, key(habitId)];
      setDismissed(next);
      storage.setItem(DISMISSED_KEY, JSON.stringify(next));
    },
  };
}

// A link shows from both sides (the book and the habit), so any change refreshes both.
const refreshLinks = (qc: QueryClient) => qc.invalidateQueries({ queryKey: linkKeys.all });
const fail = (title: string) => (err: unknown) => Alert.alert(title, describeError(err));

/** Books and folders that can tick a habit. */
export const useHabitLinks = (habitId: string) => useQuery({ queryKey: linkKeys.habit(habitId), queryFn: () => readingLinksApi.forHabit(habitId) });

export function useCreateLink() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (input: LinkInput) => readingLinksApi.create(input), onSuccess: () => refreshLinks(qc), onError: fail("Couldn't link that habit") });
}

export function useSetLinkMode() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { id: string; mode: LinkMode }) => readingLinksApi.update(v.id, { mode: v.mode }),
    onSuccess: () => refreshLinks(qc),
    onError: fail("Couldn't change that link"),
  });
}

export function useRemoveLink() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (id: string) => readingLinksApi.remove(id), onSuccess: () => refreshLinks(qc), onError: fail("Couldn't remove that link") });
}

const eventKey = (e: LinkEvent) => (e.kind === 'habit' ? `${e.linkId}:${e.day}` : `${e.linkId}:m`);

/**
 * What the last book update did for linked habits and milestones. Kept in the query cache so it
 * survives the progress form remounting after a save, and shown until answered, dismissed or replaced.
 */
export function useLinkNotices(bookId: string) {
  const qc = useQueryClient();
  const key = linkKeys.notices(bookId);
  const { data } = useQuery<LinkNotice[]>({ queryKey: key, queryFn: () => [], initialData: [], staleTime: Infinity, gcTime: Infinity });
  const drop = (e: LinkEvent) => qc.setQueryData<LinkNotice[]>(key, (prev) => (prev ?? []).filter((n) => eventKey(n.event) !== eventKey(e)));

  /** Accept a suggestion (sign 1) or take back an automatic change (sign -1). */
  const send = async (e: LinkEvent, sign: 1 | -1) => {
    try {
      if (e.kind === 'milestone') await readingLinksApi.complete(e.linkId, { done: sign === 1 });
      else await readingLinksApi.contribute(e.linkId, { day: e.day, delta: sign * e.delta, unit: e.unit });
      drop(e);
      await qc.invalidateQueries({ queryKey: compassKeys.all });
    } catch (err) {
      Alert.alert("Couldn't update that", describeError(err));
    }
  };

  return { notices: data, accept: (e: LinkEvent) => send(e, 1), undo: (e: LinkEvent) => send(e, -1), dismiss: drop };
}

/** Replace a book's notices with what an update just did. Not a hook, so mutations can call it. */
export function announceLinks(qc: QueryClient, bookId: string, outcome: LinkOutcome | undefined) {
  const notices: LinkNotice[] = [
    ...(outcome?.applied ?? []).map((event) => ({ kind: 'applied' as const, event })),
    ...(outcome?.suggestions ?? []).map((event) => ({ kind: 'suggested' as const, event })),
  ];
  qc.setQueryData(linkKeys.notices(bookId), notices);
  if (outcome?.applied.length) void qc.invalidateQueries({ queryKey: compassKeys.all });
}
