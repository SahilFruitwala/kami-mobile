import { createContext, useContext, type ReactNode } from 'react';

import { useTripActions, type TripActions } from '@/hooks/use-trips';

const BoardActions = createContext<TripActions | null>(null);

/** Creates the trip's write mutations once and shares them with every card and form on the board. */
export function BoardActionsProvider({ tripId, children }: { tripId: string; children: ReactNode }) {
  const actions = useTripActions(tripId);
  return <BoardActions.Provider value={actions}>{children}</BoardActions.Provider>;
}

export function useBoardActions(): TripActions {
  const actions = useContext(BoardActions);
  if (!actions) throw new Error('useBoardActions must be used inside <BoardActionsProvider>');
  return actions;
}
