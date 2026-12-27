'use client';

import { useCallback, useEffect, useRef, type Dispatch, type MutableRefObject } from 'react';

import { fetchApi } from '@/lib/api';

import { normalizeCommandPick, normalizeWatchlistItem, toArray } from './draftNormalize';
import {
  describePickFailure,
  isPickRejection,
  reconcileQueueWithPicks,
  type Action,
} from './draftReducer';
import type { DraftDelta, DraftPickFeedback, DraftState } from './draftTypes';

// A pick request that hangs longer than this is reported as unconfirmed and the room is read back,
// instead of holding the room in "Submitting" until the auto-pick fires.
const PICK_COMMAND_TIMEOUT_MS = 10_000;
// How long a connected v2 socket has to deliver the commit for a pick the server confirmed.
const V2_PICK_CONFIRM_TIMEOUT_MS = 5000;

interface UseDraftCommandsOptions {
  draftId: string;
  userId: string;
  memberId: string | null;
  state: DraftState;
  stateRef: MutableRefObject<DraftState>;
  isMounted: MutableRefObject<boolean>;
  dispatch: Dispatch<Action>;
  rejoin: () => void;
  invalidatePrivateStateHydration: () => void;
  hydratePrivateDraftState: (targetMemberId: string) => Promise<void>;
  refreshSnapshot: (silent: boolean) => Promise<void>;
  forceRefresh: () => Promise<void>;
  resyncFromDatabase: () => Promise<void>;
  fetchPersistedPickBackfill: () => Promise<void>;
}

export function useDraftCommands({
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
}: UseDraftCommandsOptions) {
  const queueMutationInFlightRef = useRef(false);
  const v2PickConfirmTimeoutRef = useRef<number | null>(null);

  const clearPickConfirmTimer = useCallback(() => {
    if (v2PickConfirmTimeoutRef.current === null) return;
    window.clearTimeout(v2PickConfirmTimeoutRef.current);
    v2PickConfirmTimeoutRef.current = null;
  }, []);

  useEffect(() => {
    clearPickConfirmTimer();
    return clearPickConfirmTimer;
  }, [clearPickConfirmTimer, draftId]);

  const startDraft = useCallback(async () => {
    dispatch({ type: 'SET_START_FEEDBACK', feedback: null });
    dispatch({ type: 'SET_SAVING', saving: true });
    try {
      await fetchApi(`drafts/${draftId}/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      await forceRefresh();
    } catch (err: unknown) {
      if (isMounted.current) {
        dispatch({
          type: 'SET_START_FEEDBACK',
          feedback: { message: err instanceof Error ? err.message : 'Failed to start draft' },
        });
      }
    } finally {
      if (isMounted.current) dispatch({ type: 'SET_SAVING', saving: false });
    }
  }, [dispatch, draftId, forceRefresh, isMounted]);

  const clockRevision = state.liveState.clock?.revision ?? state.liveState.revision;
  const forceAutoPick = useCallback(async () => {
    if (clockRevision === undefined) {
      throw new Error('The draft clock is still syncing. Try again in a moment.');
    }
    // The server makes the pick only if this is still the expired pick the room is showing.
    // Made or refused, the board is read back: a refusal usually means the pick moved on.
    try {
      await fetchApi(`drafts/${draftId}/auto-pick`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ expectedSchedulingVersion: clockRevision }),
      });
    } finally {
      await fetchPersistedPickBackfill();
    }
  }, [clockRevision, draftId, fetchPersistedPickBackfill]);

  const makePick = useCallback(
    async (playerId: string) => {
      // A new pick supersedes any earlier one still waiting for its realtime confirmation.
      clearPickConfirmTimer();
      const failPick = (
        message: string,
        recovery: NonNullable<DraftPickFeedback['recovery']>,
        playerName?: string
      ) =>
        dispatch({
          type: 'SET_PICK_FEEDBACK',
          feedback: { status: 'failed', playerId, playerName, message, recovery },
        });

      if (!playerId || typeof playerId !== 'string') {
        failPick('Invalid player ID provided', 'choose-another');
        return;
      }

      const player = state.availablePlayers.find((p) => String(p.id) === playerId);
      if (!player) {
        failPick('That player is no longer available.', 'choose-another');
        return;
      }

      dispatch({
        type: 'SET_PICK_FEEDBACK',
        feedback: { status: 'submitting', playerId, playerName: player.name },
      });
      dispatch({ type: 'SET_SAVING', saving: true });
      invalidatePrivateStateHydration();
      // The pick this choice is for. The server refuses it once the board has moved on, so a late
      // retry or a second tab cannot spend the manager's next turn.
      const expectedOverall = Number(
        stateRef.current.draft?.currentPick ?? stateRef.current.liveState?.currentPick
      );
      try {
        const res = await fetchApi(`drafts/${draftId}/picks`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(
            Number.isInteger(expectedOverall) && expectedOverall > 0
              ? { playerId, expectedOverall }
              : { playerId }
          ),
          signal: AbortSignal.timeout(PICK_COMMAND_TIMEOUT_MS),
        });
        const pick = normalizeCommandPick(res?.data?.pick ?? res?.pick, state.participants);
        if (!isMounted.current) return;
        if (pick) {
          const { connection } = stateRef.current;
          if (connection.protocol === 2 && connection.status === 'connected') {
            // Keep pickFeedback in 'submitting' until the authoritative v2 PICK_MADE commit lands
            // (cleared in APPLY_V2_COMMIT). A socket that reports connected but stalls never sends
            // it, so after a grace period the saved pick goes on the board and, when the socket
            // had not delivered it, the room rejoins for a fresh baseline.
            clearPickConfirmTimer();
            v2PickConfirmTimeoutRef.current = window.setTimeout(() => {
              v2PickConfirmTimeoutRef.current = null;
              if (!isMounted.current) return;
              const delivered = stateRef.current.picks.some(
                (boardPick) => String(boardPick.id) === String(pick.id)
              );
              dispatch({ type: 'SET_PERSISTED_PICKS', picks: [pick] });
              dispatch({ type: 'PICK_CONFIRM_TIMEOUT', playerId });
              if (!delivered) rejoin();
            }, V2_PICK_CONFIRM_TIMEOUT_MS);
          } else {
            const commandData = res?.data ?? res ?? {};
            const delta: DraftDelta = {
              type: 'PICK_MADE',
              payload: {
                pick,
                currentPick: commandData.currentPick,
                isComplete: commandData.isComplete,
                status: commandData.status,
                round: commandData.round,
                direction: commandData.direction,
                pickStartedAt: commandData.pickStartedAt,
                pickDeadlineAt: commandData.pickDeadlineAt,
              },
              ts: Date.now(),
            };
            // The command response is the persisted result, so it applies while a v2 socket is
            // down. The delta may still be dropped by the event-time gate when the server clock
            // runs ahead of this device, so the pick also goes in through the ungated persisted
            // path, and a silent read-back moves the turn on.
            dispatch({ type: 'APPLY_DELTAS', deltas: [delta], source: 'persisted' });
            dispatch({ type: 'SET_PERSISTED_PICKS', picks: [pick] });
            dispatch({ type: 'SET_PICK_FEEDBACK', feedback: null });
            void refreshSnapshot(true);
          }
        } else {
          failPick(
            'The pick was sent but the room did not receive confirmation. Refresh the room.',
            'refresh',
            player.name
          );
          void refreshSnapshot(true);
        }
      } catch (err: unknown) {
        if (isMounted.current) {
          const { message, recovery } = describePickFailure(err);
          failPick(message, recovery, player.name);
          // A timeout or lost response may hide a saved pick, so read the room back quietly.
          if (recovery === 'refresh') void refreshSnapshot(true);
          // A refusal means the board is behind the server: resync it in the background.
          if (isPickRejection(err)) void resyncFromDatabase().catch(() => undefined);
        }
      } finally {
        if (isMounted.current) dispatch({ type: 'SET_SAVING', saving: false });
      }
    },
    [
      clearPickConfirmTimer,
      dispatch,
      draftId,
      invalidatePrivateStateHydration,
      isMounted,
      refreshSnapshot,
      rejoin,
      resyncFromDatabase,
      state.availablePlayers,
      state.participants,
      stateRef,
    ]
  );

  const updateQueue = useCallback(
    async (queue: string[]) => {
      if (!Array.isArray(queue)) {
        throw new Error('Queue must be an array');
      }

      if (queueMutationInFlightRef.current) {
        throw new Error('A queue update is already in progress');
      }

      const me = state.participants.find((p) => String(p.userId) === String(userId));
      const targetMemberId = me ? String(me.id) : undefined;
      if (!targetMemberId) {
        throw new Error('Unable to identify your draft membership');
      }

      const desiredQueue = reconcileQueueWithPicks(queue, state.picks);
      queueMutationInFlightRef.current = true;
      invalidatePrivateStateHydration();
      try {
        const queuePayload = desiredQueue.map((playerId, index) => ({
          playerId,
          rank: index + 1,
        }));

        const res = await fetchApi(`drafts/${draftId}/pre-queue`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            queue: queuePayload,
            // Lets the server keep players queued on another device since this list loaded.
            basePlayerIds: toArray<string>(me?.queue).map(String),
          }),
        });

        const persistedQueue = toArray<{ rank?: number; playerId?: string }>(
          res?.data?.queue ?? res?.queue
        )
          .slice()
          .sort((a, b) => Number(a?.rank ?? 0) - Number(b?.rank ?? 0))
          .map((item) => String(item?.playerId))
          .filter(Boolean);

        const delta: DraftDelta = {
          type: 'QUEUE_UPDATED',
          payload: { memberId: targetMemberId, queue: persistedQueue },
          ts: Date.now(),
        };
        // A reconnect may start private hydration while this PUT is pending. The confirmed
        // mutation must invalidate that older read before its queue is committed locally.
        invalidatePrivateStateHydration();
        dispatch({ type: 'APPLY_DELTAS', deltas: [delta] });
      } catch (err: unknown) {
        if (isMounted.current) {
          await hydratePrivateDraftState(targetMemberId);
        }
        throw err instanceof Error ? err : new Error('Failed to update queue');
      } finally {
        queueMutationInFlightRef.current = false;
      }
    },
    [
      dispatch,
      draftId,
      hydratePrivateDraftState,
      invalidatePrivateStateHydration,
      isMounted,
      state.participants,
      state.picks,
      userId,
    ]
  );

  const addToWatchlist = useCallback(
    async (playerId: string) => {
      const normalizedPlayerId = String(playerId);
      const player = state.availablePlayers.find((entry) => String(entry.id) === String(playerId));
      if (!player) {
        console.warn('Player is not available to add to watchlist', { playerId });
        return;
      }

      if (!memberId) {
        console.warn('Unable to identify draft membership for watchlist update');
        return;
      }

      if (
        state.pendingWatchlistPlayerIds.some((id) => String(id) === normalizedPlayerId) ||
        state.watchlistItems.some((item) => String(item.playerId) === normalizedPlayerId)
      ) {
        return;
      }

      const nextPriority =
        Math.max(0, ...state.watchlistItems.map((item) => Number(item.priority ?? 0))) + 1;
      const optimisticItem = normalizeWatchlistItem(
        {
          id: `optimistic-watchlist-${normalizedPlayerId}`,
          playerId: normalizedPlayerId,
          priority: nextPriority,
          addedAt: new Date().toISOString(),
        },
        player,
        nextPriority
      );

      dispatch({ type: 'SET_WATCHLIST_PENDING', playerId: normalizedPlayerId, pending: true });
      invalidatePrivateStateHydration();
      if (optimisticItem) {
        dispatch({ type: 'MERGE_WATCHLIST_ITEM', item: optimisticItem });
      }

      try {
        const res = await fetchApi(`drafts/${draftId}/watchlist`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            playerId,
            priority: nextPriority,
          }),
        });

        const persistedItem = normalizeWatchlistItem(
          res?.data?.watchlistItem ?? res?.watchlistItem,
          player,
          nextPriority
        );

        if (persistedItem) {
          dispatch({
            type: 'MERGE_WATCHLIST_ITEM',
            item: persistedItem,
          });
        } else {
          await hydratePrivateDraftState(memberId);
        }
      } catch (err: unknown) {
        // Never dispatch fatal SET_ERROR for a watchlist failure (that would unmount the live draft room).
        console.warn('Failed to add player to watchlist', err);
        dispatch({ type: 'REMOVE_WATCHLIST_ITEM', playerId: normalizedPlayerId });
      } finally {
        if (isMounted.current) {
          dispatch({
            type: 'SET_WATCHLIST_PENDING',
            playerId: normalizedPlayerId,
            pending: false,
          });
        }
      }
    },
    [
      dispatch,
      draftId,
      hydratePrivateDraftState,
      invalidatePrivateStateHydration,
      isMounted,
      memberId,
      state.availablePlayers,
      state.pendingWatchlistPlayerIds,
      state.watchlistItems,
    ]
  );

  const saveWatchlistNote = useCallback(
    async (playerId: string, notes: string) => {
      const normalizedPlayerId = String(playerId);
      if (!memberId) return;
      if (state.pendingWatchlistPlayerIds.some((id) => String(id) === normalizedPlayerId)) {
        return;
      }

      const existing = state.watchlistItems.find(
        (item) => String(item.playerId) === normalizedPlayerId
      );
      const player = state.availablePlayers.find(
        (entry) => String(entry.id) === normalizedPlayerId
      );
      const priority =
        existing?.priority ??
        Math.max(0, ...state.watchlistItems.map((item) => Number(item.priority ?? 0))) + 1;
      const trimmedNotes = notes.trim();
      const optimisticItem = normalizeWatchlistItem(
        {
          id: existing?.id ?? `optimistic-watchlist-${normalizedPlayerId}`,
          playerId: normalizedPlayerId,
          priority,
          notes: trimmedNotes || undefined,
          addedAt: existing?.addedAt ?? new Date().toISOString(),
          player: existing?.player,
        },
        player,
        priority
      );

      dispatch({ type: 'SET_WATCHLIST_PENDING', playerId: normalizedPlayerId, pending: true });
      invalidatePrivateStateHydration();
      if (optimisticItem) {
        dispatch({ type: 'MERGE_WATCHLIST_ITEM', item: optimisticItem });
      }

      try {
        const res = await fetchApi(`drafts/${draftId}/watchlist`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            playerId: normalizedPlayerId,
            ...(existing ? {} : { priority }),
            notes: trimmedNotes,
          }),
        });

        const persistedItem = normalizeWatchlistItem(
          res?.data?.watchlistItem ?? res?.watchlistItem,
          player,
          priority
        );
        if (persistedItem) {
          dispatch({ type: 'MERGE_WATCHLIST_ITEM', item: persistedItem });
        } else {
          await hydratePrivateDraftState(memberId);
        }
      } catch (err: unknown) {
        console.warn('Failed to save watchlist note', err);
        if (existing) {
          dispatch({ type: 'MERGE_WATCHLIST_ITEM', item: existing });
        } else {
          dispatch({ type: 'REMOVE_WATCHLIST_ITEM', playerId: normalizedPlayerId });
        }
        throw err instanceof Error ? err : new Error('Failed to save watchlist note');
      } finally {
        if (isMounted.current) {
          dispatch({ type: 'SET_WATCHLIST_PENDING', playerId: normalizedPlayerId, pending: false });
        }
      }
    },
    [
      dispatch,
      draftId,
      hydratePrivateDraftState,
      invalidatePrivateStateHydration,
      isMounted,
      memberId,
      state.availablePlayers,
      state.pendingWatchlistPlayerIds,
      state.watchlistItems,
    ]
  );

  const removeFromWatchlist = useCallback(
    async (playerId: string) => {
      const normalizedPlayerId = String(playerId);
      if (!memberId) {
        console.warn('Unable to identify draft membership for watchlist removal');
        return;
      }

      if (state.pendingWatchlistPlayerIds.some((id) => String(id) === normalizedPlayerId)) {
        return;
      }

      const existingItem = state.watchlistItems.find(
        (item) => String(item.playerId) === normalizedPlayerId
      );
      if (!existingItem) return;

      dispatch({ type: 'SET_WATCHLIST_PENDING', playerId: normalizedPlayerId, pending: true });
      invalidatePrivateStateHydration();
      dispatch({ type: 'REMOVE_WATCHLIST_ITEM', playerId: normalizedPlayerId });
      try {
        await fetchApi(`drafts/${draftId}/watchlist?playerId=${encodeURIComponent(playerId)}`, {
          method: 'DELETE',
        });
      } catch (err: unknown) {
        // Never dispatch fatal SET_ERROR for a watchlist failure (that would unmount the live draft room).
        console.warn('Failed to remove player from watchlist', err);
        dispatch({ type: 'MERGE_WATCHLIST_ITEM', item: existingItem });
      } finally {
        if (isMounted.current) {
          dispatch({
            type: 'SET_WATCHLIST_PENDING',
            playerId: normalizedPlayerId,
            pending: false,
          });
        }
      }
    },
    [
      dispatch,
      draftId,
      invalidatePrivateStateHydration,
      isMounted,
      memberId,
      state.pendingWatchlistPlayerIds,
      state.watchlistItems,
    ]
  );

  const toggleWatchlist = useCallback(
    async (playerId: string) => {
      if (state.pendingWatchlistPlayerIds.some((id) => String(id) === String(playerId))) {
        return;
      }

      if (state.watchlistItems.some((item) => String(item.playerId) === String(playerId))) {
        await removeFromWatchlist(playerId);
        return;
      }

      await addToWatchlist(playerId);
    },
    [addToWatchlist, removeFromWatchlist, state.pendingWatchlistPlayerIds, state.watchlistItems]
  );

  const isInWatchlist = useCallback(
    (playerId: string) =>
      state.watchlistItems.some((item) => String(item.playerId) === String(playerId)),
    [state.watchlistItems]
  );

  return {
    startDraft,
    forceAutoPick,
    makePick,
    updateQueue,
    addToWatchlist,
    saveWatchlistNote,
    removeFromWatchlist,
    toggleWatchlist,
    isInWatchlist,
  };
}
