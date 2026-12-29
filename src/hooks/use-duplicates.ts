import { useDbQuery } from '@/hooks/use-library';
import { countDuplicateGroups, listDuplicateGroups } from '@/lib/library-merge';

export const useDuplicateCount = () => useDbQuery(countDuplicateGroups, [], ['items']);

/** Articles saved more than once, grouped; each group newest first. */
export const useDuplicateGroups = () => useDbQuery(listDuplicateGroups, [], ['items']);
