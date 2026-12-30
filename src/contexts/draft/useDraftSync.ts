'use client';

import { useCallback, useEffect, useRef, type Dispatch, type MutableRefObject } from 'react';

import { fetchApi } from '@/lib/api';
import { PERSISTED_PICK_BACKFILL_INTERVAL_MS } from '@/lib/draftBoardFreshness';
import { isDraftBeforeStart } from '@/lib/draftRoomSequencing';
import type { DraftPick } from '@/types/draft';

import {
  buildDraftStateBackfillDelta,
  buildPersistedPickBackfillDeltas,
  buildPersistedPickBackfillEndpoint,
  getExpectedPersistedPickCount,
  getPersistedPickBackfillSinceMs,
  isDraftReconciliationStatus,
  loadAvailablePlayersHydration,
  normalizeCommandPick,
  normalizeSnapshot,
  normalizeWatchlistItem,
  shouldHydratePersistedPicks,
  shouldStartAvailablePlayerHydration,
  sortWatchlistItems,
  toArray,
} from './draftNormalize';
import type { Action } from './draftReducer';
import type { DraftSnapshot, DraftState, DraftWatchlistItem } from './draftTypes';
import {
  getResyncRetryDelayMs,
  loadDraftResyncBaseline,
  NO_STORE_READ,
  useDraftResync,
} from './useDraftResync';

const PERSISTED_PICK_PAGE_SIZE = 200;
// Without the socket, a scheduled room reads the draft back this often so a start made elsewhere
// reaches it.
const SCHEDULED_DRAFT_POLL_INTERVAL_MS = 15_000;

interface UseDraftSyncOptions {
  draftId: string;
  memberId: string | null;
  initialSnapshot?: DraftSnapshot | null;
  state: DraftState;
  stateRef: MutableRefObject<DraftState>;
  isMounted: MutableRefObject<boolean>;
  dispatch: Dispatch<Action>;
  rejoinRef: MutableRefObject<() => void>;
}

export function useDraftSync({
  draftId,
  memberId,
  initialSnapshot,
  state,
  stateRef,
  isMounted,
  dispatch,
  rejoinRef,
}: UseDraftSyncOptions) {
  const hydratedQueueMemberIdRef = useRef<string | null>(null);
  const initialHydrateStartedRef = useRef(Boolean(initialSnapshot));
  const availablePlayersHydratingRef = useRef(false);
  const availablePlayersGenerationRef = useRef(0);
  const availablePlayersRetryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const persistedPickHydratingRef = useRef(false);
  const hydratedPlayersKeyRef = useRef<string | null>(null);
  const availablePlayersRef = useRef(state.availablePlayers);
  const draftLoadedRef = useRef<boolean>(Boolean(state.draft));
  const privateStateHydrationRef = useRef<{
    generation: number;
    controller: AbortController | null;
  }>({ generation: 0, controller: null });

  availablePlayersRef.current = state.availablePlayers;
  draftLoadedRef.current = Boolean(state.draft);

  useEffect(() => {
    hydratedPlayersKeyRef.current = null;
    return () => {
      // Leaving the room drops its player read and any retry waiting to run.
      availablePlayersGenerationRef.current += 1;
      availablePlayersHydratingRef.current = false;
      if (availablePlayersRetryTimerRef.current)
        clearTimeout(availablePlayersRetryTimerRef.current);
      availablePlayersRetryTimerRef.current = null;
    };
  }, [draftId]);

  useEffect(() => {
    const hydration = privateStateHydrationRef.current;
    return () => {
      hydration.generation += 1;
      hydration.controller?.abort();
      hydration.controller = null;
    };
  }, []);

  const hydrateAvailablePlayers = useCallback(
    async (statSeason?: number | null, force = false, attempt = 0) => {
      const hydrationKey = `${draftId}:${statSeason ?? 'latest'}`;
      if (availablePlayersHydratingRef.current && !force) return;
      if (!force && hydratedPlayersKeyRef.current === hydrationKey) return;

      // A season change starts a new read without waiting for the last one, so only the newest read
      // may change the room.
      const generation = ++availablePlayersGenerationRef.current;
      const isNewest = () => availablePlayersGenerationRef.current === generation;
      availablePlayersHydratingRef.current = true;
      if (availablePlayersRetryTimerRef.current)
        clearTimeout(availablePlayersRetryTimerRef.current);
      availablePlayersRetryTimerRef.current = null;

      try {
        const hydration = await loadAvailablePlayersHydration({
          draftId,
          statSeason,
          onFirstPage: (firstPage) => {
            if (!isMounted.current || !isNewest()) return;
            dispatch({ type: 'SET_AVAILABLE_PLAYERS', ...firstPage });
          },
        });

        if (!isMounted.current || !isNewest()) return;
        hydratedPlayersKeyRef.current = hydrationKey;
        availablePlayersHydratingRef.current = false;
        dispatch({ type: 'SET_AVAILABLE_PLAYERS', ...hydration });
      } catch {
        // Keep the draft usable and try again on a backoff. The load still counts as running while
        // it waits, so a draft update cannot start a second read or cut the wait short.
        if (!isMounted.current || !isNewest()) return;
        availablePlayersRetryTimerRef.current = setTimeout(() => {
          void hydrateAvailablePlayers(statSeason, true, attempt + 1);
        }, getResyncRetryDelayMs(attempt));
      }
    },
    [dispatch, draftId, isMounted]
  );

  const loadMyQueue = useCallback(
    async (signal: AbortSignal): Promise<string[]> => {
      const res = await fetchApi(`drafts/${draftId}/pre-queue`, { signal });
      return toArray<{ rank?: number; playerId?: string }>(res?.data?.queue ?? res?.queue)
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
    [dispatch, invalidatePrivateStateHydration, isMounted, loadMyQueue, loadMyWatchlist]
  );

  const handlePrivateStateReconnect = useCallback(() => {
    if (!memberId) return;
    void hydratePrivateDraftState(memberId);
  }, [hydratePrivateDraftState, memberId]);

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
  }, [dispatch, draftId, isMounted, state.draft, state.participants, state.picks.length]);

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
      } catch (err: unknown) {
        if (!isMounted.current || silent) return;
        dispatch({
          type: 'SET_ERROR',
          error: err instanceof Error ? err.message : 'Failed to refresh draft state',
        });
      } finally {
        if (isMounted.current && showInitialLoader)
          dispatch({ type: 'SET_LOADING', loading: false });
      }
    },
    [
      dispatch,
      draftId,
      hydrateAvailablePlayers,
      hydratePrivateDraftState,
      isMounted,
      memberId,
      state.statSeason,
    ]
  );

  const forceRefresh = useCallback(() => refreshSnapshot(false), [refreshSnapshot]);

  const isScheduled = isDraftBeforeStart(state.draft?.status);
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
    if (connection.protocol === 2 && connection.status === 'connected') rejoinRef.current();
    const baseline = await loadDraftResyncBaseline(draftId, stateRef.current.participants);
    if (!isMounted.current) return;
    dispatch({ type: 'SET_SNAPSHOT', snapshot: baseline });
  }, [dispatch, draftId, isMounted, rejoinRef, stateRef]);
  useDraftResync(state.connection.needsResync === true, resyncFromDatabase);

  const setStatSeason = useCallback(
    async (season: number) => {
      if (!Number.isFinite(season) || season === state.statSeason) return;

      dispatch({ type: 'SET_STAT_SEASON', season });
      await hydrateAvailablePlayers(season, true);
    },
    [dispatch, hydrateAvailablePlayers, state.statSeason]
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
    dispatch,
    draftId,
    isMounted,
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

  return {
    invalidatePrivateStateHydration,
    hydratePrivateDraftState,
    handlePrivateStateReconnect,
    refreshSnapshot,
    forceRefresh,
    resyncFromDatabase,
    setStatSeason,
    fetchPersistedPickBackfill,
  };
}
