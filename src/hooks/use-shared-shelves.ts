import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { invalidateShelves, shelfKeys } from '@/hooks/use-shelves';
import { LIVE, useShowing } from '@/hooks/use-showing';
import { sharedShelvesApi } from '@/lib/api/shared-shelves';
import type { ShelfTab } from '@/lib/api/types';
import { serverReady } from '@/lib/server-ready';

/** The shared shelves you belong to, and whether you may make one. Null on a server without them. */
export function useSharedShelves() {
  // Being invited happens elsewhere; coming back to the screen is a good moment to look.
  return useQuery({ queryKey: shelfKeys.shared(), queryFn: sharedShelvesApi.list, enabled: serverReady, subscribed: useShowing() });
}

/** One shared shelf. `null` once it is gone, or you no longer belong to it. */
export function useSharedShelf(id: string | undefined) {
  return useQuery({
    ...LIVE,
    subscribed: useShowing(),
    queryKey: shelfKeys.sharedShelf(id ?? ''),
    queryFn: () => sharedShelvesApi.get(id!),
    enabled: serverReady && !!id,
  });
}

export function useShelfActivity(id: string, limit: number) {
  return useQuery({
    ...LIVE,
    subscribed: useShowing(),
    queryKey: shelfKeys.sharedActivity(id, limit),
    queryFn: () => sharedShelvesApi.activity(id, limit),
    enabled: serverReady,
    placeholderData: (prev) => prev,
  });
}

export function useCreateSharedShelf() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { name: string; type: ShelfTab }) => sharedShelvesApi.create(input),
    onSuccess: () => invalidateShelves(qc),
  });
}

/** Take a shelf you left, deleted or lost off this device. */
export function useForgetShelf() {
  const qc = useQueryClient();
  return (id: string) => {
    qc.removeQueries({ queryKey: shelfKeys.sharedShelf(id) });
    qc.removeQueries({
      queryKey: ['shelves', 'detail'],
      predicate: (q) => (q.state.data as { shelf?: { id: string } | null } | null | undefined)?.shelf?.id === id,
    });
    // Not awaited, so the screen moves on before the shelf reads as missing.
    void qc.invalidateQueries({ queryKey: shelfKeys.shared() });
  };
}

/** What people can do to a shelf itself; the server decides who may. */
export function useManageSharedShelf(id: string) {
  const qc = useQueryClient();
  // Also after a failure: the likeliest reason is that something changed.
  const onSettled = () => invalidateShelves(qc);
  const onError = () => void onSettled();
  return {
    rename: useMutation({ mutationFn: (name: string) => sharedShelvesApi.rename(id, name), onSettled }),
    newCode: useMutation({ mutationFn: () => sharedShelvesApi.newCode(id), onSettled }),
    revokeCode: useMutation({ mutationFn: () => sharedShelvesApi.revokeCode(id), onSettled }),
    removeMember: useMutation({ mutationFn: (memberId: string) => sharedShelvesApi.removeMember(id, memberId), onSettled }),
    leave: useMutation({ mutationFn: () => sharedShelvesApi.leave(id), onError }),
    remove: useMutation({ mutationFn: () => sharedShelvesApi.remove(id), onError }),
  };
}

/** What an invite leads to. Asked once per code: each look counts toward a limit, so writes never repeat it. */
export function useShelfInvite(code: string) {
  return useQuery({
    queryKey: ['shelf-invite', code] as const,
    queryFn: () => sharedShelvesApi.preview(code),
    enabled: serverReady,
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
  });
}

export function useJoinSharedShelf() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (code: string) => sharedShelvesApi.join(code),
    onSuccess: () => qc.invalidateQueries({ queryKey: shelfKeys.shared(), refetchType: 'all' }),
  });
}
