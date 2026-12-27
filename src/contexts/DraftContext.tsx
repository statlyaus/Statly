'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
} from 'react';

import { useSocket, useSocketReconnectExhausted } from '@/contexts/SocketContext';
import { getDraftPickCoordinate } from '@/lib/draftOrder';
import { resolvePickOwnerMemberId } from '@/lib/draftPickOwnership';
import {
  toDraftRealtimeV2ClientDelta,
  type DraftRealtimeV2ClientCommit,
} from '@/services/realtime/draftRealtimeV2Client';
import type { DraftParticipant } from '@/types/draft';
import type {
  ConnectionStatus,
  DraftContextValue,
  DraftDelta,
  DraftLiveState,
  DraftPickFeedback,
  DraftSnapshot,
  DraftState,
  DraftWatchlistItem,
  LegacyDraftSnapshot,
} from './draft/draftTypes';
import {
  computeCurrentSlot,
  excludeDraftedAvailablePlayers,
  normalizeSnapshot,
  shouldHydrateAvailablePlayers,
  shouldStartAvailablePlayerHydration,
} from './draft/draftNormalize';
import { reconcileParticipantQueues, reconcileQueueWithPicks, reducer } from './draft/draftReducer';
import { useDraftCommands } from './draft/useDraftCommands';
import { useDraftSocket } from './draft/useDraftSocket';
import { useDraftSync } from './draft/useDraftSync';

export type {
  DraftDelta,
  DraftLiveState,
  DraftPickFeedback,
  DraftSnapshot,
  DraftWatchlistItem,
  LegacyDraftSnapshot,
};
export {
  excludeDraftedAvailablePlayers,
  reconcileQueueWithPicks,
  shouldHydrateAvailablePlayers,
  shouldStartAvailablePlayerHydration,
};

const DraftContext = createContext<DraftContextValue | undefined>(undefined);

/* --------------------------------- Provider -------------------------------- */

export function DraftProvider({
  draftId,
  userId,
  initialSnapshot,
  children,
}: {
  draftId: string;
  userId: string;
  initialSnapshot?: DraftSnapshot | null;
  children: React.ReactNode;
}) {
  const socket = useSocket();
  const liveUpdatesDown = useSocketReconnectExhausted();
  const isMounted = useRef(true);
  const deltaQueueRef = useRef<DraftDelta[]>([]);
  const rafScheduledRef = useRef(false);
  const rejoinRef = useRef<() => void>(() => {});

  const initial = useMemo<DraftState>(() => {
    const snap = normalizeSnapshot(initialSnapshot ?? null);
    return {
      draft: snap.draft,
      participants: reconcileParticipantQueues(snap.participants, snap.picks),
      picks: snap.picks,
      availablePlayers: excludeDraftedAvailablePlayers(snap.availablePlayers, snap.picks),
      playerDirectory: {},
      draftReadiness: snap.draftReadiness,
      selectedCategories: snap.selectedCategories,
      categoryDirections: {},
      positionLimits: null,
      statSeason: snap.statSeason,
      statSeasons: snap.statSeasons,
      watchlistItems: [],
      pendingWatchlistPlayerIds: [],
      liveState: snap.liveState,
      connection: {
        status: 'disconnected',
        lastEventAt: snap.ts,
        lastRevision: snap.revision,
        lastSequence: snap.throughSequence,
        needsResync: false,
      },
      isLoading: !initialSnapshot,
      isSaving: false,
      error: null,
      pickFeedback: null,
      startFeedback: null,
    };
  }, [initialSnapshot]);

  const [state, dispatch] = useReducer(reducer, initial);
  // Async commands read the connection and board as they are when the response lands, not as they
  // were when the command started.
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);

  const me = useMemo(
    () => state.participants.find((p) => String(p.userId) === String(userId)),
    [state.participants, userId]
  );
  const memberId = me ? String(me.id) : null;

  // rAF-batched delta application
  const scheduleDeltaFlush = useCallback(() => {
    if (rafScheduledRef.current) return;
    rafScheduledRef.current = true;
    requestAnimationFrame(() => {
      rafScheduledRef.current = false;
      if (!isMounted.current) return;
      const deltas = deltaQueueRef.current.splice(0, deltaQueueRef.current.length);
      if (deltas.length) dispatch({ type: 'APPLY_DELTAS', deltas });
    });
  }, []);

  // Stable callbacks for socket handlers
  const handleSnapshot = useCallback((snapshot: DraftSnapshot) => {
    dispatch({ type: 'SET_SNAPSHOT', snapshot: normalizeSnapshot(snapshot) });
  }, []);

  const handleDelta = useCallback(
    (delta: DraftDelta) => {
      deltaQueueRef.current.push(delta);
      scheduleDeltaFlush();
    },
    [scheduleDeltaFlush]
  );

  const handleV2Commit = useCallback((commit: DraftRealtimeV2ClientCommit) => {
    const converted = commit.events.map(toDraftRealtimeV2ClientDelta);
    if (converted.some((delta) => delta === null)) return false;
    const deltas = converted as DraftDelta[];
    const snapshot = commit.snapshot
      ? normalizeSnapshot({ ...commit.snapshot, schemaVersion: 1 })
      : undefined;

    dispatch({
      type: 'APPLY_V2_COMMIT',
      snapshot,
      deltas,
      throughSequence: commit.throughSequence,
      draftId: commit.draftId,
      generation: commit.generation,
    });
    return true;
  }, []);

  const handleStatusChange = useCallback((s: ConnectionStatus) => {
    dispatch({ type: 'SET_CONNECTION', status: s });
  }, []);

  const handleMembershipRemoved = useCallback(() => {
    dispatch({
      type: 'SET_ERROR',
      error: "You're no longer a member of this league, so this draft room has closed.",
    });
  }, []);

  const {
    invalidatePrivateStateHydration,
    hydratePrivateDraftState,
    handlePrivateStateReconnect,
    refreshSnapshot,
    forceRefresh,
    resyncFromDatabase,
    setStatSeason,
    fetchPersistedPickBackfill,
  } = useDraftSync({
    draftId,
    memberId,
    initialSnapshot,
    state,
    stateRef,
    isMounted,
    dispatch,
    rejoinRef,
  });

  // Socket join + backfill. Shared snapshots intentionally omit private strategy state, so every
  // rejoin refreshes the authenticated member's queue and watchlist through their scoped routes.
  const { rejoin } = useDraftSocket({
    socket,
    draftId,
    onSnapshot: handleSnapshot,
    onDelta: handleDelta,
    onV2Commit: handleV2Commit,
    setStatus: handleStatusChange,
    onReconnect: handlePrivateStateReconnect,
    onMembershipRemoved: handleMembershipRemoved,
  });
  rejoinRef.current = rejoin;

  const {
    startDraft,
    forceAutoPick,
    makePick,
    updateQueue,
    addToWatchlist,
    saveWatchlistNote,
    removeFromWatchlist,
    toggleWatchlist,
    isInWatchlist,
  } = useDraftCommands({
    draftId,
    userId,
    memberId,
    state,
    stateRef,
    isMounted,
    dispatch,
    rejoin,
    invalidatePrivateStateHydration,
    hydratePrivateDraftState,
    refreshSnapshot,
    forceRefresh,
    resyncFromDatabase,
    fetchPersistedPickBackfill,
  });

  /* ------------------------------- Derivations ------------------------------ */

  const yourSlot =
    me?.draftOrder ?? (me as (DraftParticipant & { slot?: number }) | undefined)?.slot;

  // On the clock in a live draft, whether or not a command is in flight.
  const isYourTurn = useMemo(() => {
    if (!state.draft) return false;
    if (state.liveState?.isYourTurn) return true;

    const teamCount = state.participants.length;
    const currentPick = Number(state.draft.currentPick ?? state.liveState?.currentPick ?? 0);
    const persistedOnClockMemberId = state.liveState.onClockTeamId;
    let onClock = false;
    if (persistedOnClockMemberId) {
      onClock = String(persistedOnClockMemberId) === String(me?.id);
    } else if (Number.isInteger(currentPick) && currentPick > 0 && teamCount > 0) {
      const coordinate = getDraftPickCoordinate(
        state.draft.settings.draftType,
        currentPick,
        teamCount
      );
      const slotToMemberId = new Map(
        state.participants.map((p) => [
          Number(p.draftOrder ?? (p as DraftParticipant & { slot?: number }).slot ?? 0),
          String(p.id),
        ])
      );
      const ownerMemberId = resolvePickOwnerMemberId(
        coordinate.round,
        coordinate.slot,
        slotToMemberId,
        state.draft.pickOwnerships
      );
      onClock = ownerMemberId
        ? String(ownerMemberId) === String(me?.id)
        : Boolean(
            computeCurrentSlot(currentPick, teamCount, state.draft.settings.draftType) &&
            yourSlot &&
            Number(coordinate.slot) === Number(yourSlot)
          );
    }

    const status = String(state.draft.status ?? '').toUpperCase();
    const live = status === 'LIVE' || status === 'IN_PROGRESS';

    return !!(live && onClock);
  }, [state.draft, state.liveState, state.participants, me?.id, yourSlot]);

  const isPickSubmitting = state.pickFeedback?.status === 'submitting';
  const canMakePick =
    !state.isSaving && !isPickSubmitting && (Boolean(state.liveState?.isYourTurn) || isYourTurn);

  const dismissPickFeedback = useCallback(() => {
    dispatch({ type: 'SET_PICK_FEEDBACK', feedback: null });
  }, []);

  const dismissStartFeedback = useCallback(() => {
    dispatch({ type: 'SET_START_FEEDBACK', feedback: null });
  }, []);

  /* ------------------------------- Provide value ---------------------------- */

  const value: DraftContextValue = useMemo(
    () => ({
      draftId,
      userId,
      ...state,
      makePick,
      startDraft,
      forceAutoPick,
      updateQueue,
      addToWatchlist,
      saveWatchlistNote,
      removeFromWatchlist,
      toggleWatchlist,
      isInWatchlist,
      forceRefresh,
      liveUpdatesDown,
      setStatSeason,
      canMakePick,
      isYourTurn,
      dismissPickFeedback,
      dismissStartFeedback,
    }),
    [
      addToWatchlist,
      canMakePick,
      isYourTurn,
      dismissPickFeedback,
      dismissStartFeedback,
      draftId,
      forceRefresh,
      forceAutoPick,
      isInWatchlist,
      liveUpdatesDown,
      makePick,
      removeFromWatchlist,
      saveWatchlistNote,
      setStatSeason,
      startDraft,
      state,
      toggleWatchlist,
      updateQueue,
      userId,
    ]
  );

  return <DraftContext.Provider value={value}>{children}</DraftContext.Provider>;
}

/* ---------------------------------- Hook ----------------------------------- */

// Exported for reducer tests.
export { reducer as draftReducer, normalizeSnapshot as normalizeDraftSnapshot };

export function useDraft(): DraftContextValue {
  const ctx = useContext(DraftContext);
  if (!ctx) {
    throw new Error('useDraft must be used within a DraftProvider');
  }
  return ctx;
}
