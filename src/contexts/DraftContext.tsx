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
import { fetchApi } from '@/lib/api';
import { PERSISTED_PICK_BACKFILL_INTERVAL_MS } from '@/lib/draftBoardFreshness';
import {
  toDraftRealtimeV2ClientDelta,
  type DraftRealtimeV2ClientCommit,
} from '@/services/realtime/draftRealtimeV2Client';
import type { DraftPick } from '@/types/draft';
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
  buildDraftStateBackfillDelta,
  buildPersistedPickBackfillDeltas,
  buildPersistedPickBackfillEndpoint,
  computeCurrentSlot,
  excludeDraftedAvailablePlayers,
  getExpectedPersistedPickCount,
  getPersistedPickBackfillSinceMs,
  isDraftReconciliationStatus,
  loadAvailablePlayersHydration,
  normalizeCommandPick,
  normalizeSnapshot,
  normalizeWatchlistItem,
  shouldHydrateAvailablePlayers,
  shouldHydratePersistedPicks,
  shouldStartAvailablePlayerHydration,
  sortWatchlistItems,
  toArray,
} from './draft/draftNormalize';
import {
  describePickFailure,
  isPickRejection,
  reconcileParticipantQueues,
  reconcileQueueWithPicks,
  reducer,
} from './draft/draftReducer';
import { loadDraftResyncBaseline, NO_STORE_READ, useDraftResync } from './draft/useDraftResync';
import { useDraftSocket } from './draft/useDraftSocket';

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
const PERSISTED_PICK_PAGE_SIZE = 200;
// A pick request that hangs longer than this is reported as unconfirmed and the room is read back,
// instead of holding the room in "Submitting" until the auto-pick fires.
const PICK_COMMAND_TIMEOUT_MS = 10_000;
// How long a connected v2 socket has to deliver the commit for a pick the server confirmed.
const V2_PICK_CONFIRM_TIMEOUT_MS = 5000;
// Without the socket, a scheduled room reads the draft back this often so a start made elsewhere
// reaches it.
const SCHEDULED_DRAFT_POLL_INTERVAL_MS = 15_000;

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
  const hydratedQueueMemberIdRef = useRef<string | null>(null);
  const initialHydrateStartedRef = useRef(Boolean(initialSnapshot));
  const availablePlayersHydratingRef = useRef(false);
  const persistedPickHydratingRef = useRef(false);
  const queueMutationInFlightRef = useRef(false);
  const privateStateHydrationRef = useRef<{
    generation: number;
    controller: AbortController | null;
  }>({ generation: 0, controller: null });

  const initial = useMemo<DraftState>(() => {
    const snap = normalizeSnapshot(initialSnapshot ?? null);
    return {
      draft: snap.draft,
      participants: reconcileParticipantQueues(snap.participants, snap.picks),
      picks: snap.picks,
      availablePlayers: excludeDraftedAvailablePlayers(snap.availablePlayers, snap.picks),
      draftReadiness: snap.draftReadiness,
      selectedCategories: snap.selectedCategories,
      categoryDirections: {},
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

  const hydratedPlayersKeyRef = useRef<string | null>(null);
  const availablePlayersRef = useRef(initial.availablePlayers);
  const draftLoadedRef = useRef<boolean>(Boolean(initial.draft));
  const v2PickConfirmTimeoutRef = useRef<number | null>(null);

  const [state, dispatch] = useReducer(reducer, initial);
  // Async commands read the connection and board as they are when the response lands, not as they
  // were when the command started.
  const stateRef = useRef(state);
  stateRef.current = state;
  availablePlayersRef.current = state.availablePlayers;
  draftLoadedRef.current = Boolean(state.draft);

  useEffect(() => {
    hydratedPlayersKeyRef.current = null;
    if (v2PickConfirmTimeoutRef.current !== null) {
      window.clearTimeout(v2PickConfirmTimeoutRef.current);
      v2PickConfirmTimeoutRef.current = null;
    }
    return () => {
      if (v2PickConfirmTimeoutRef.current !== null) {
        window.clearTimeout(v2PickConfirmTimeoutRef.current);
        v2PickConfirmTimeoutRef.current = null;
      }
    };
  }, [draftId]);

  const memberId = useMemo(() => {
    const me = state.participants.find(
      (participant) => String((participant as any).userId) === String(userId)
    );
    return me ? String((me as any).id) : null;
  }, [state.participants, userId]);

  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
      privateStateHydrationRef.current.generation += 1;
      privateStateHydrationRef.current.controller?.abort();
      privateStateHydrationRef.current.controller = null;
    };
  }, []);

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

  const hydrateAvailablePlayers = useCallback(
    async (statSeason?: number | null, force = false) => {
      const hydrationKey = `${draftId}:${statSeason ?? 'latest'}`;
      if (availablePlayersHydratingRef.current && !force) return;
      if (!force && hydratedPlayersKeyRef.current === hydrationKey) return;

      availablePlayersHydratingRef.current = true;

      try {
        const hydration = await loadAvailablePlayersHydration({
          draftId,
          statSeason,
          onFirstPage: (firstPage) => {
            if (!isMounted.current) return;
            dispatch({ type: 'SET_AVAILABLE_PLAYERS', ...firstPage });
          },
        });

        if (!isMounted.current) return;
        hydratedPlayersKeyRef.current = hydrationKey;
        dispatch({ type: 'SET_AVAILABLE_PLAYERS', ...hydration });
      } catch {
        // Keep the draft usable even if the player pool hydrate fails.
      } finally {
        availablePlayersHydratingRef.current = false;
      }
    },
    [draftId]
  );

  const loadMyQueue = useCallback(
    async (signal: AbortSignal): Promise<string[]> => {
      const res = await fetchApi(`drafts/${draftId}/pre-queue`, { signal });
      return toArray<any>(res?.data?.queue ?? res?.queue)
        .slice()
        .sort((a, b) => Number(a?.rank ?? 0) - Number(b?.rank ?? 0))
        .map((item) => String(item?.playerId))
        .filter(Boolean);
    },
    [draftId]
  );

  const loadMyWatchlist = useCallback(
    async (signal: AbortSignal): Promise<DraftWatchlistItem[]> => {
      const res = await fetchApi(`drafts/${draftId}/watchlist`, { signal });
      const items = toArray<
        Omit<DraftWatchlistItem, 'rank' | 'addedAt'> & {
          rank?: number;
          addedAt?: string;
        }
      >(res?.data?.watchlist ?? res?.watchlist).flatMap((item) => {
        const normalized = normalizeWatchlistItem(item);
        return normalized ? [normalized] : [];
      });

      return sortWatchlistItems(items);
    },
    [draftId]
  );

  const invalidatePrivateStateHydration = useCallback(() => {
    privateStateHydrationRef.current.generation += 1;
    privateStateHydrationRef.current.controller?.abort();
    privateStateHydrationRef.current.controller = null;
  }, []);

  const hydratePrivateDraftState = useCallback(
    async (targetMemberId: string) => {
      invalidatePrivateStateHydration();
      const generation = privateStateHydrationRef.current.generation;
      const controller = new AbortController();
      privateStateHydrationRef.current.controller = controller;

      const [queueResult, watchlistResult] = await Promise.allSettled([
        loadMyQueue(controller.signal),
        loadMyWatchlist(controller.signal),
      ]);

      if (
        !isMounted.current ||
        privateStateHydrationRef.current.generation !== generation ||
        controller.signal.aborted
      ) {
        return;
      }

      if (queueResult.status === 'fulfilled') {
        dispatch({
          type: 'APPLY_DELTAS',
          deltas: [
            {
              type: 'QUEUE_UPDATED',
              payload: { memberId: targetMemberId, queue: queueResult.value },
              ts: Date.now(),
            },
          ],
        });
      }

      if (watchlistResult.status === 'fulfilled') {
        dispatch({ type: 'SET_WATCHLIST', items: watchlistResult.value });
      }

      if (privateStateHydrationRef.current.controller === controller) {
        privateStateHydrationRef.current.controller = null;
      }
    },
    [invalidatePrivateStateHydration, loadMyQueue, loadMyWatchlist]
  );

  const handlePrivateStateReconnect = useCallback(() => {
    if (!memberId) return;
    void hydratePrivateDraftState(memberId);
  }, [hydratePrivateDraftState, memberId]);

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
  });

  const hydratePersistedPickPages = useCallback(async () => {
    if (!state.draft || persistedPickHydratingRef.current) return;

    const expectedPickCount = getExpectedPersistedPickCount(state.draft);
    if (expectedPickCount <= state.picks.length) return;

    persistedPickHydratingRef.current = true;

    try {
      const persistedPicks: DraftPick[] = [];
      let page = 1;
      let hasMore = true;

      while (hasMore && persistedPicks.length < expectedPickCount) {
        const res = await fetchApi(
          `drafts/${draftId}/picks?page=${page}&pageSize=${PERSISTED_PICK_PAGE_SIZE}`,
          {
            cache: 'no-store',
            headers: { 'Cache-Control': 'no-cache' },
          }
        );
        const rawPicks = toArray<unknown>(res?.data?.picks ?? res?.picks);
        const normalizedPicks = rawPicks.flatMap((rawPick) => {
          const pick = normalizeCommandPick(rawPick, state.participants);
          return pick ? [pick] : [];
        });

        persistedPicks.push(...normalizedPicks);

        hasMore =
          Boolean(res?.data?.pagination?.hasMore) &&
          rawPicks.length > 0 &&
          normalizedPicks.length > 0;
        page += 1;
      }

      if (!isMounted.current || persistedPicks.length === 0) return;

      dispatch({ type: 'SET_PERSISTED_PICKS', picks: persistedPicks });
    } catch {
      // Persisted picks are a catch-up path; keep socket and draft controls usable if it fails.
    } finally {
      persistedPickHydratingRef.current = false;
    }
  }, [draftId, state.draft, state.participants, state.picks.length]);

  useEffect(() => {
    const hydrationKey = `${draftId}:${state.statSeason ?? 'latest'}`;
    if (
      !state.draft ||
      hydratedPlayersKeyRef.current === hydrationKey ||
      !shouldStartAvailablePlayerHydration(
        state.availablePlayers,
        availablePlayersHydratingRef.current
      )
    ) {
      return;
    }
    void hydrateAvailablePlayers(state.statSeason);
  }, [draftId, state.draft, state.availablePlayers, state.statSeason, hydrateAvailablePlayers]);

  useEffect(() => {
    if (!shouldHydratePersistedPicks(state.draft, state.picks)) return;
    void hydratePersistedPickPages();
  }, [hydratePersistedPickPages, state.draft, state.picks]);

  useEffect(() => {
    if (!memberId) return;
    const hydrationKey = `${draftId}:${memberId}`;
    if (hydratedQueueMemberIdRef.current === hydrationKey) return;

    hydratedQueueMemberIdRef.current = hydrationKey;
    void hydratePrivateDraftState(memberId);
  }, [draftId, hydratePrivateDraftState, memberId]);

  /* ------------------------------- Action APIs ------------------------------ */

  // A silent refresh is a background poll: it keeps the room on screen, skips the player pool and
  // the private queue and watchlist reloads, and leaves a failure to the next poll.
  const refreshSnapshot = useCallback(
    async (silent: boolean) => {
      const showInitialLoader = !silent && !draftLoadedRef.current;
      if (showInitialLoader) dispatch({ type: 'SET_LOADING', loading: true });
      try {
        const res = await fetchApi(`drafts/${draftId}`, NO_STORE_READ);
        const snap = normalizeSnapshot(res?.data ?? res);
        if (!isMounted.current) return;
        dispatch({ type: 'SET_SNAPSHOT', snapshot: snap });
        const hydrationKey = `${draftId}:${state.statSeason ?? 'latest'}`;
        if (
          !silent &&
          snap.draft &&
          hydratedPlayersKeyRef.current !== hydrationKey &&
          shouldStartAvailablePlayerHydration(
            availablePlayersRef.current,
            availablePlayersHydratingRef.current
          )
        ) {
          await hydrateAvailablePlayers(state.statSeason);
        }
        if (memberId && !silent) {
          await hydratePrivateDraftState(memberId);
        }
      } catch (err: any) {
        if (!isMounted.current || silent) return;
        dispatch({
          type: 'SET_ERROR',
          error: err?.message ?? 'Failed to refresh draft state',
        });
      } finally {
        if (isMounted.current && showInitialLoader)
          dispatch({ type: 'SET_LOADING', loading: false });
      }
    },
    [draftId, hydrateAvailablePlayers, hydratePrivateDraftState, memberId, state.statSeason]
  );

  const forceRefresh = useCallback(() => refreshSnapshot(false), [refreshSnapshot]);

  const isScheduled = String(state.draft?.status ?? '').toUpperCase() === 'SCHEDULED';
  const socketConnected = state.connection.status === 'connected';
  useEffect(() => {
    if (!isScheduled || socketConnected) return;
    const intervalId = window.setInterval(() => {
      void refreshSnapshot(true);
    }, SCHEDULED_DRAFT_POLL_INTERVAL_MS);
    return () => window.clearInterval(intervalId);
  }, [isScheduled, refreshSnapshot, socketConnected]);

  // A sequence gap or reconnect leaves the board unproven. The resync reads the draft and its whole
  // pick set in the background and retries until one lands; it never replaces the room with an
  // error, which stays for the first load. A connected v2 socket owns the room and ignores database
  // snapshots, so it is asked for a fresh baseline as well.
  const resyncFromDatabase = useCallback(async () => {
    const { connection } = stateRef.current;
    if (connection.protocol === 2 && connection.status === 'connected') rejoin();
    const baseline = await loadDraftResyncBaseline(draftId, stateRef.current.participants);
    if (!isMounted.current) return;
    dispatch({ type: 'SET_SNAPSHOT', snapshot: baseline });
  }, [draftId, rejoin]);
  useDraftResync(state.connection.needsResync === true, resyncFromDatabase);

  const setStatSeason = useCallback(
    async (season: number) => {
      if (!Number.isFinite(season) || season === state.statSeason) return;

      dispatch({ type: 'SET_STAT_SEASON', season });
      await hydrateAvailablePlayers(season, true);
    },
    [hydrateAvailablePlayers, state.statSeason]
  );

  const fetchPersistedPickBackfill = useCallback(async () => {
    if (!state.draft) return;

    if (state.connection.protocol === 2 && state.connection.status === 'connected') return;

    if (!isDraftReconciliationStatus(state.draft.status)) return;

    const shouldLoadInitialPersistedPicks =
      state.picks.length === 0 && Number(state.draft.currentPick ?? 0) > 1;
    const sinceMs = getPersistedPickBackfillSinceMs({
      draft: state.draft,
      picks: state.picks,
      lastEventAt: state.connection.lastEventAt,
    });

    try {
      const res = await fetchApi(buildPersistedPickBackfillEndpoint(draftId, sinceMs));
      const persistedPicks = toArray<unknown>(res?.data?.picks ?? res?.picks);
      const draftStateDelta = buildDraftStateBackfillDelta(
        res?.data?.draftState ?? res?.draftState
      );

      const deltas = buildPersistedPickBackfillDeltas({
        rawPicks: persistedPicks,
        existingPicks: state.picks,
        participants: state.participants,
        lastEventAt: state.connection.lastEventAt,
        loadInitialPicks: shouldLoadInitialPersistedPicks,
      });
      const reconciledDeltas = draftStateDelta ? [...deltas, draftStateDelta] : deltas;

      if (!isMounted.current || reconciledDeltas.length === 0) return;

      dispatch({
        type: 'APPLY_DELTAS',
        deltas: reconciledDeltas,
        source: 'persisted',
      });

      // Silent: a failed read mid-draft is left to the next poll. The full-screen error is for the
      // first load only.
      if (!draftStateDelta) {
        await refreshSnapshot(true);
      }
    } catch {
      // Socket delivery is still primary; persisted-pick polling is a silent catch-up path.
    }
  }, [
    draftId,
    refreshSnapshot,
    state.connection.lastEventAt,
    state.connection.protocol,
    state.connection.status,
    state.draft,
    state.participants,
    state.picks,
  ]);

  const fetchPersistedPickBackfillRef = useRef(fetchPersistedPickBackfill);
  fetchPersistedPickBackfillRef.current = fetchPersistedPickBackfill;

  useEffect(() => {
    if (initialHydrateStartedRef.current || initialSnapshot || state.draft) return;

    initialHydrateStartedRef.current = true;
    void forceRefresh();
  }, [forceRefresh, initialSnapshot, state.draft]);

  const draftReconciliationStatus = String(state.draft?.status ?? '').toUpperCase();
  const isV2SocketConnected =
    state.connection.protocol === 2 && state.connection.status === 'connected';

  useEffect(() => {
    if (!draftReconciliationStatus || !isDraftReconciliationStatus(draftReconciliationStatus)) {
      return;
    }
    if (isV2SocketConnected) return;

    const intervalId = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
        return;
      }
      void fetchPersistedPickBackfillRef.current();
    }, PERSISTED_PICK_BACKFILL_INTERVAL_MS);

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void fetchPersistedPickBackfillRef.current();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.clearInterval(intervalId);
    };
  }, [draftReconciliationStatus, isV2SocketConnected]);

  const startDraft = useCallback(async () => {
    dispatch({ type: 'SET_START_FEEDBACK', feedback: null });
    dispatch({ type: 'SET_SAVING', saving: true });
    try {
      await fetchApi(`drafts/${draftId}/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      await forceRefresh();
    } catch (err: any) {
      if (isMounted.current) {
        dispatch({
          type: 'SET_START_FEEDBACK',
          feedback: { message: err?.message ?? 'Failed to start draft' },
        });
      }
    } finally {
      if (isMounted.current) dispatch({ type: 'SET_SAVING', saving: false });
    }
  }, [draftId, forceRefresh]);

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

  const clearPickConfirmTimer = useCallback(() => {
    if (v2PickConfirmTimeoutRef.current === null) return;
    window.clearTimeout(v2PickConfirmTimeoutRef.current);
    v2PickConfirmTimeoutRef.current = null;
  }, []);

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
      } catch (err: any) {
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
      draftId,
      invalidatePrivateStateHydration,
      refreshSnapshot,
      rejoin,
      resyncFromDatabase,
      state.availablePlayers,
      state.participants,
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

      const me = state.participants.find((p) => String((p as any).userId) === String(userId));
      const memberId = me ? String((me as any).id) : undefined;
      if (!memberId) {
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
          }),
        });

        const persistedQueue = toArray<any>(res?.data?.queue ?? res?.queue)
          .slice()
          .sort((a, b) => Number(a?.rank ?? 0) - Number(b?.rank ?? 0))
          .map((item) => String(item?.playerId))
          .filter(Boolean);

        const delta: DraftDelta = {
          type: 'QUEUE_UPDATED',
          payload: { memberId, queue: persistedQueue },
          ts: Date.now(),
        };
        // A reconnect may start private hydration while this PUT is pending. The confirmed
        // mutation must invalidate that older read before its queue is committed locally.
        invalidatePrivateStateHydration();
        dispatch({ type: 'APPLY_DELTAS', deltas: [delta] });
      } catch (err: any) {
        if (isMounted.current) {
          await hydratePrivateDraftState(memberId);
        }
        throw err instanceof Error ? err : new Error('Failed to update queue');
      } finally {
        queueMutationInFlightRef.current = false;
      }
    },
    [
      draftId,
      hydratePrivateDraftState,
      invalidatePrivateStateHydration,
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
      } catch (err: any) {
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
      draftId,
      hydratePrivateDraftState,
      invalidatePrivateStateHydration,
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
      } catch (err: any) {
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
      draftId,
      invalidatePrivateStateHydration,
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

  /* ------------------------------- Derivations ------------------------------ */

  const me = useMemo(
    () => state.participants.find((p) => String((p as any).userId) === String(userId)),
    [state.participants, userId]
  );
  const yourSlot = me?.draftOrder ?? (me as any)?.slot;

  // On the clock in a live draft, whether or not a command is in flight.
  const isYourTurn = useMemo(() => {
    if (!state.draft) return false;
    if (state.liveState?.isYourTurn) return true;

    const teamCount = state.participants.length;
    const currentPick = Number(
      (state.draft as any).currentPick ?? state.liveState?.currentPick ?? 0
    );
    const persistedOnClockMemberId = state.liveState.onClockTeamId;
    const currentSlot = computeCurrentSlot(currentPick, teamCount, state.draft.settings.draftType);
    const onClock = persistedOnClockMemberId
      ? String(persistedOnClockMemberId) === String(me?.id)
      : Boolean(currentSlot && yourSlot && Number(currentSlot) === Number(yourSlot));

    const status = String((state.draft as any).status ?? '').toUpperCase();
    const live = status === 'LIVE' || status === 'IN_PROGRESS';

    return !!(live && onClock);
  }, [state.draft, state.liveState, state.participants.length, me?.id, yourSlot]);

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
