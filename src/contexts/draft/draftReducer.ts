import { DraftClockPayloadSchema } from '@/services/realtime/draftStateWire';
import type { DraftPositionLimits } from '@/lib/draftSettings';
import type { DraftOperationalReadiness } from '@/types/draftReadiness';
import type { FantasyCategoryKey } from '@/types/fantasyCategories';
import type { CategoryDirection } from '@/types/leagues';
import type {
  DraftState as DraftCore,
  DraftPlayer,
  DraftPick,
  DraftParticipant,
} from '@/types/draft';
import type {
  ConnectionStatus,
  DraftDelta,
  DraftPickFeedback,
  DraftSnapshot,
  DraftState,
  DraftWatchlistItem,
} from './draftTypes';
import {
  excludeDraftedAvailablePlayers,
  getDraftedPlayerIds,
  getPickOrder,
  mergeParticipantQueues,
  mergeSnapshotDraft,
  mergeWatchlistItem,
  normalizeCommandPick,
  normalizeDraftCore,
  normalizeSnapshot,
  removeWatchlistItem,
  setPendingPlayerId,
  toArray,
  toOptionalDate,
} from './draftNormalize';

/* --------------------------------- Reducer --------------------------------- */

export type Action =
  | { type: 'SET_SNAPSHOT'; snapshot: ReturnType<typeof normalizeSnapshot> }
  | {
      type: 'SET_AVAILABLE_PLAYERS';
      players: DraftPlayer[];
      draftedPlayers?: DraftPlayer[];
      selectedCategories?: FantasyCategoryKey[];
      categoryDirections?: Partial<Record<FantasyCategoryKey, CategoryDirection>>;
      positionLimits?: DraftPositionLimits | null;
      seasonYear?: number | null;
      statSeason?: number | null;
      statSeasons?: number[];
      draftReadiness?: DraftOperationalReadiness | null;
    }
  | { type: 'SET_STAT_SEASON'; season: number }
  | { type: 'SET_WATCHLIST'; items: DraftWatchlistItem[] }
  | { type: 'MERGE_WATCHLIST_ITEM'; item: DraftWatchlistItem }
  | { type: 'REMOVE_WATCHLIST_ITEM'; playerId: string }
  | { type: 'SET_WATCHLIST_PENDING'; playerId: string; pending: boolean }
  | { type: 'SET_PERSISTED_PICKS'; picks: DraftPick[] }
  | { type: 'APPLY_DELTAS'; deltas: DraftDelta[]; source?: 'persisted' }
  | {
      type: 'APPLY_V2_COMMIT';
      snapshot?: ReturnType<typeof normalizeSnapshot>;
      deltas: DraftDelta[];
      throughSequence: number;
      draftId: string;
      generation: number;
    }
  | { type: 'SET_CONNECTION'; status: ConnectionStatus; latencyMs?: number }
  | { type: 'SET_SAVING'; saving: boolean }
  | { type: 'SET_LOADING'; loading: boolean }
  | { type: 'SET_ERROR'; error: string | null }
  | { type: 'SET_PICK_FEEDBACK'; feedback: DraftPickFeedback | null }
  | { type: 'PICK_CONFIRM_TIMEOUT'; playerId: string }
  | { type: 'SET_START_FEEDBACK'; feedback: { message: string } | null };

export type NormalizedDraftSnapshot = ReturnType<typeof normalizeSnapshot>;

export function shouldIgnoreSnapshot(
  state: DraftState,
  snapshot: NormalizedDraftSnapshot
): boolean {
  const lastRevision = state.connection.lastRevision;
  if (snapshot.revision !== undefined && lastRevision !== undefined) {
    return snapshot.revision < lastRevision;
  }

  const incomingTs = snapshot.ts;
  const lastEventAt = state.connection.lastEventAt ?? 0;
  return Boolean(incomingTs && incomingTs < lastEventAt);
}

export function applySnapshotState(
  state: DraftState,
  snapshot: NormalizedDraftSnapshot
): DraftState {
  if (shouldIgnoreSnapshot(state, snapshot)) {
    return { ...state, isLoading: false };
  }

  return mergeSnapshotState(state, snapshot);
}

/** Players on the old board but not the new one: a commissioner undid their pick, so they are free. */
function playersBackInPool(
  state: DraftState,
  picks: DraftPick[],
  listed: DraftPlayer[]
): DraftPlayer[] {
  const taken = getDraftedPlayerIds(picks);
  const listedIds = new Set(listed.map((player) => String(player.id)));
  return state.picks.flatMap(({ player }) => {
    const id = String(player?.id ?? '');
    if (!id || taken.has(id) || listedIds.has(id)) return [];
    return [state.playerDirectory?.[id] ?? player];
  });
}

/** The turn only goes back when a pick was undone, and that pick is still on this board. */
function pickWasUndone(before: DraftCore | null, after: DraftCore | null): boolean {
  return Boolean(before && after && Number(after.currentPick) < Number(before.currentPick));
}

export function mergeSnapshotState(
  state: DraftState,
  snapshot: NormalizedDraftSnapshot
): DraftState {
  // A deleted or refused draft arrives as an error, so a reply with no draft in it says nothing about
  // the room. Applying it would swap a live board for "Draft Not Found".
  if (!snapshot.draft && state.draft) return { ...state, isLoading: false };

  const incomingDraft =
    snapshot.draft && state.draft
      ? {
          // An older read's pick count outlives an undone pick, and the room would then load picks
          // forever. A baseline with the picks replaces it, with its own count or none.
          ...(snapshot.includesPicks ? { picksSummary: undefined } : {}),
          ...snapshot.draft,
          ...(!snapshot.includesPickOwnerships && state.draft.pickOwnerships !== undefined
            ? { pickOwnerships: state.draft.pickOwnerships }
            : {}),
          settings: {
            ...snapshot.draft.settings,
            ...(!snapshot.includesDraftType ? { draftType: state.draft.settings.draftType } : {}),
            ...(!snapshot.includesTimePerPick
              ? { timePerPick: state.draft.settings.timePerPick }
              : {}),
            ...(!snapshot.includesOvernightPause
              ? {
                  overnightPauseStartHour: state.draft.settings.overnightPauseStartHour ?? null,
                  overnightPauseEndHour: state.draft.settings.overnightPauseEndHour ?? null,
                }
              : {}),
          },
        }
      : snapshot.draft;
  const draft = mergeSnapshotDraft(incomingDraft, state.draft);
  const snapshotParticipants = snapshot.includesParticipantQueues
    ? snapshot.participants
    : mergeParticipantQueues(snapshot.participants, state.participants);
  const picks = snapshot.includesPicks ? snapshot.picks : state.picks;
  const participants = reconcileParticipantQueues(snapshotParticipants, picks);
  const pickFeedback =
    state.pickFeedback && getDraftedPlayerIds(picks).has(String(state.pickFeedback.playerId))
      ? null
      : state.pickFeedback;
  const listedPlayers = excludeDraftedAvailablePlayers(
    snapshot.includesAvailablePlayers ? snapshot.availablePlayers : state.availablePlayers,
    picks
  );
  // An empty list is still loading, and that load brings them back.
  const availablePlayers =
    listedPlayers.length > 0
      ? [...listedPlayers, ...playersBackInPool(state, picks, listedPlayers)]
      : listedPlayers;

  return {
    ...state,
    draft,
    participants,
    picks,
    availablePlayers,
    draftReadiness: snapshot.draftReadiness ?? state.draftReadiness,
    selectedCategories:
      snapshot.selectedCategories.length > 0
        ? snapshot.selectedCategories
        : state.selectedCategories,
    statSeason: snapshot.statSeason ?? state.statSeason,
    statSeasons: snapshot.statSeasons.length > 0 ? snapshot.statSeasons : state.statSeasons,
    liveState: { ...state.liveState, ...snapshot.liveState },
    pickFeedback,
    isLoading: false,
    error: null,
    connection: {
      ...state.connection,
      lastEventAt: snapshot.ts ?? state.connection.lastEventAt,
      lastRevision: snapshot.revision ?? state.connection.lastRevision,
      lastSequence: snapshot.throughSequence ?? state.connection.lastSequence,
      // Only a baseline that carries the pick set proves the board is whole again. The draft read
      // (GET /drafts/:id) has no picks, so it leaves a pending resync for the resync loop.
      needsResync: snapshot.includesPicks
        ? false
        : state.connection.needsResync || pickWasUndone(state.draft, draft),
    },
  };
}

export function mergePersistedPicks(existing: DraftPick[], incoming: DraftPick[]): DraftPick[] {
  const picksById = new Map<string, DraftPick>();
  for (const pick of existing) picksById.set(String(pick.id), pick);
  for (const pick of incoming) picksById.set(String(pick.id), pick);
  return Array.from(picksById.values()).sort((a, b) => getPickOrder(a) - getPickOrder(b));
}

/**
 * Maps a failed pick command to what the room tells the manager and the recovery it offers. A 4xx
 * is the server refusing the pick as sent, so resending it cannot succeed and no retry is offered
 * for a 400 or 409; the room resyncs the board instead.
 */
export function describePickFailure(err: unknown): {
  message: string;
  recovery: NonNullable<DraftPickFeedback['recovery']>;
} {
  const status = (err as { status?: unknown } | null)?.status;
  // Without a 4xx rejection (a timeout, network loss or 5xx) the server may already have saved the
  // pick, so resubmitting could fail confusingly; refresh to check instead.
  if (typeof status !== 'number' || status >= 500) {
    return {
      message: 'We could not confirm whether your pick was saved. Refresh the room to check.',
      recovery: 'refresh',
    };
  }
  const serverMessage = err instanceof Error && err.message ? err.message : 'Failed to make pick';
  const reason = serverMessage.toLowerCase();
  if (status === 409) {
    if (reason.includes('made for you')) {
      return {
        message: 'Your pick window closed and the pick was made for you.',
        recovery: 'choose-another',
      };
    }
    if (reason.includes('state changed') || reason.includes('scheduling changed')) {
      return { message: "The board changed. It's been refreshed.", recovery: 'choose-another' };
    }
    return { message: 'That pick has already been made.', recovery: 'choose-another' };
  }
  if (status === 400) {
    if (reason.includes('not your turn')) {
      return { message: "It's not your turn to pick.", recovery: 'choose-another' };
    }
    if (reason.includes('already picked')) {
      return {
        message: 'That player has already been drafted. Choose another player.',
        recovery: 'choose-another',
      };
    }
    if (reason.includes('no open roster spot')) {
      return { message: `${serverMessage}. Choose another player.`, recovery: 'choose-another' };
    }
    return { message: serverMessage, recovery: 'choose-another' };
  }
  return { message: serverMessage, recovery: 'retry' };
}

/** A 4xx means the server refused the pick as sent, which usually means the board is behind. */
export function isPickRejection(err: unknown): boolean {
  const status = (err as { status?: unknown } | null)?.status;
  return typeof status === 'number' && status >= 400 && status < 500;
}

export function reconcileQueueWithPicks(queue: unknown, picks: DraftPick[]): string[] {
  const draftedPlayerIds = getDraftedPlayerIds(picks);
  const seenPlayerIds = new Set<string>();
  const reconciledQueue: string[] = [];

  for (const value of toArray<unknown>(queue)) {
    const playerId = String(value ?? '').trim();
    if (!playerId || draftedPlayerIds.has(playerId) || seenPlayerIds.has(playerId)) continue;
    seenPlayerIds.add(playerId);
    reconciledQueue.push(playerId);
  }

  return reconciledQueue;
}

export function reconcileParticipantQueues(
  participants: DraftParticipant[],
  picks: DraftPick[]
): DraftParticipant[] {
  return participants.map((participant) => ({
    ...participant,
    queue: reconcileQueueWithPicks(participant.queue, picks),
  }));
}

export function applyPersistedPicksState(
  state: DraftState,
  incomingPicks: DraftPick[]
): DraftState {
  const picks = mergePersistedPicks(state.picks, incomingPicks);
  const draftedPlayerIds = getDraftedPlayerIds(picks);

  return {
    ...state,
    picks,
    participants: reconcileParticipantQueues(state.participants, picks),
    availablePlayers: state.availablePlayers.filter(
      (player) => !draftedPlayerIds.has(String(player.id))
    ),
    pickFeedback:
      state.pickFeedback && draftedPlayerIds.has(String(state.pickFeedback.playerId))
        ? null
        : state.pickFeedback,
    error: null,
  };
}

export function applyDelta(state: DraftState, delta: DraftDelta): DraftState {
  const ts = delta.ts ?? Date.now();
  const lastEventAt = state.connection.lastEventAt ?? 0;
  const lastRevision = state.connection.lastRevision;
  if (delta.revision !== undefined && lastRevision !== undefined && delta.revision < lastRevision) {
    return state;
  }
  if (
    delta.revision !== undefined &&
    lastRevision !== undefined &&
    delta.revision > lastRevision + 1
  ) {
    return {
      ...state,
      connection: {
        ...state.connection,
        status: 'reconnecting',
        needsResync: true,
      },
    };
  }
  if (delta.revision === undefined && ts < lastEventAt) {
    return state;
  }

  let next = {
    ...state,
    connection: {
      ...state.connection,
      lastEventAt: Math.max(lastEventAt, ts),
      lastRevision: delta.revision ?? state.connection.lastRevision,
    },
  };

  switch (delta.type) {
    case 'SNAPSHOT': {
      const snap = normalizeSnapshot(delta.payload as DraftSnapshot);
      return applySnapshotState(next, snap);
    }
    case 'PICK_MADE': {
      const payload = delta.payload as {
        pick?: unknown;
        currentPick?: unknown;
        isComplete?: unknown;
        status?: unknown;
        round?: unknown;
        direction?: unknown;
        pickStartedAt?: unknown;
        pickDeadlineAt?: unknown;
        schedulingVersion?: unknown;
        durationSeconds?: unknown;
        serverNow?: unknown;
      };
      const rawPick = payload?.pick;
      const pick = normalizeCommandPick(rawPick, next.participants);
      if (!pick) return next;
      const picks = [
        ...next.picks.filter((existing) => String(existing.id) !== String(pick.id)),
        pick,
      ].sort((a, b) => {
        return getPickOrder(a) - getPickOrder(b);
      });
      const pid = String(
        pick.player?.id ?? (pick as DraftPick & { playerId?: string }).playerId ?? ''
      );
      const availablePlayers = next.availablePlayers.filter((p) => String(p.id) !== pid);
      const participants = reconcileParticipantQueues(next.participants, picks);
      const nextCurrentPick =
        typeof payload.currentPick === 'number' && Number.isFinite(payload.currentPick)
          ? payload.currentPick
          : undefined;
      const isComplete = payload.isComplete === true;
      const nextStatus =
        typeof payload.status === 'string' ? payload.status : isComplete ? 'COMPLETED' : undefined;
      const draft = next.draft
        ? {
            ...next.draft,
            ...(nextCurrentPick !== undefined ? { currentPick: nextCurrentPick } : {}),
            ...(nextStatus ? { status: nextStatus as DraftCore['status'] } : {}),
            ...(typeof payload.round === 'number' && Number.isFinite(payload.round)
              ? { round: payload.round }
              : {}),
            ...(typeof payload.direction === 'string'
              ? { direction: payload.direction as DraftCore['direction'] }
              : {}),
            ...(payload.pickStartedAt !== undefined
              ? {
                  pickStartedAt:
                    payload.pickStartedAt === null
                      ? null
                      : (toOptionalDate(payload.pickStartedAt) ?? null),
                }
              : {}),
            ...(payload.pickDeadlineAt !== undefined
              ? {
                  pickDeadlineAt:
                    payload.pickDeadlineAt === null
                      ? null
                      : (toOptionalDate(payload.pickDeadlineAt) ??
                        next.draft.pickDeadlineAt ??
                        null),
                }
              : {}),
          }
        : next.draft;
      const schedulingVersion = Number(delta.revision ?? payload.schedulingVersion);
      const durationSeconds =
        typeof payload.durationSeconds === 'number' && payload.durationSeconds > 0
          ? payload.durationSeconds
          : (next.liveState.clock?.durationSeconds ?? next.draft?.settings.timePerPick ?? 120);
      const clockServerNow =
        typeof payload.serverNow === 'string' ? payload.serverNow : new Date(ts).toISOString();
      const clockResult = DraftClockPayloadSchema.safeParse(
        nextStatus === 'COMPLETED'
          ? {
              status: 'COMPLETED',
              revision: schedulingVersion,
              durationSeconds,
              serverNow: clockServerNow,
            }
          : payload.pickStartedAt && payload.pickDeadlineAt
            ? {
                status: 'LIVE',
                revision: schedulingVersion,
                durationSeconds,
                serverNow: clockServerNow,
                startedAt: payload.pickStartedAt,
                deadlineAt: payload.pickDeadlineAt,
              }
            : null
      );
      const liveState = {
        ...next.liveState,
        ...(nextCurrentPick !== undefined ? { currentPick: nextCurrentPick } : {}),
        // The snapshot's on-clock member belonged to the pick that was just made; once the pick
        // advances, the turn is derived from the slot until the next snapshot names it again.
        ...(nextCurrentPick !== undefined && nextCurrentPick !== next.liveState.currentPick
          ? { onClockTeamId: undefined }
          : {}),
        ...(clockResult.success
          ? {
              clock: clockResult.data,
              revision: clockResult.data.revision,
              clockReceivedAt: Date.now(),
            }
          : {}),
      };
      // The room now shows this pick, so feedback about submitting it is settled.
      const pickFeedback =
        next.pickFeedback && String(next.pickFeedback.playerId) === pid ? null : next.pickFeedback;
      return { ...next, draft, liveState, picks, availablePlayers, participants, pickFeedback };
    }
    case 'PLAYER_REMOVED': {
      const { playerId } = delta.payload as { playerId: string };
      if (!playerId) return next;
      return {
        ...next,
        participants: next.participants.map((participant) => ({
          ...participant,
          queue: Array.isArray(participant.queue)
            ? participant.queue.filter((queuedId) => String(queuedId) !== String(playerId))
            : [],
        })),
        availablePlayers: next.availablePlayers.filter((p) => String(p.id) !== String(playerId)),
      };
    }
    case 'PLAYER_ADDED': {
      const { player } = delta.payload as { player: DraftPlayer };
      if (!player) return next;
      if (next.availablePlayers.some((p) => String(p.id) === String(player.id))) return next;
      return { ...next, availablePlayers: [...next.availablePlayers, player] };
    }
    case 'QUEUE_UPDATED': {
      const { memberId, userId, queue } = delta.payload as {
        memberId?: string;
        userId?: string;
        queue: string[];
      };
      const participants = next.participants.map((m) =>
        (memberId && String(m.id) === String(memberId)) ||
        (userId && String(m.userId) === String(userId))
          ? { ...m, queue: reconcileQueueWithPicks(queue, next.picks) }
          : m
      );
      return { ...next, participants };
    }
    case 'STATE_PATCH': {
      const { draft: draftPatch, liveState: livePatch } = (delta.payload ??
        {}) as Partial<DraftState>;
      const includesClock = Boolean(
        livePatch && Object.prototype.hasOwnProperty.call(livePatch, 'clock')
      );
      const clockResult = includesClock
        ? DraftClockPayloadSchema.safeParse(livePatch?.clock)
        : null;
      if (
        clockResult &&
        (!clockResult.success ||
          (delta.revision !== undefined && clockResult.data.revision !== delta.revision))
      ) {
        return {
          ...next,
          connection: {
            ...next.connection,
            status: 'reconnecting',
            needsResync: true,
          },
        };
      }
      const incomingDeadline = draftPatch?.pickDeadlineAt
        ? toOptionalDate(draftPatch.pickDeadlineAt)?.toISOString()
        : draftPatch && 'pickDeadlineAt' in draftPatch
          ? null
          : undefined;
      const currentClockDeadline =
        next.liveState.clock?.status === 'LIVE' ? next.liveState.clock.deadlineAt : null;
      const invalidatesClock = Boolean(
        draftPatch &&
        ((draftPatch.status && draftPatch.status !== next.liveState.clock?.status) ||
          (incomingDeadline !== undefined && incomingDeadline !== currentClockDeadline))
      );
      const draft =
        draftPatch && next.draft
          ? normalizeDraftCore({ ...next.draft, ...draftPatch })
          : draftPatch
            ? normalizeDraftCore(draftPatch)
            : next.draft;
      return {
        ...next,
        ...(pickWasUndone(next.draft, draft)
          ? { connection: { ...next.connection, needsResync: true } }
          : {}),
        draft,
        liveState: {
          ...next.liveState,
          ...(invalidatesClock ? { clock: undefined, clockReceivedAt: undefined } : {}),
          ...(livePatch ?? {}),
          ...(clockResult?.success
            ? {
                clock: clockResult.data,
                revision: clockResult.data.revision,
                clockReceivedAt: Date.now(),
              }
            : {}),
        },
      };
    }
    default:
      return next;
  }
}

export function reducer(state: DraftState, action: Action): DraftState {
  switch (action.type) {
    case 'SET_SNAPSHOT': {
      // A connected v2 socket owns the room. Once it drops, a database snapshot is the only way to
      // clear a pending resync, so it applies like a persisted pick does.
      if (state.connection.protocol === 2 && state.connection.status === 'connected') return state;
      if (shouldIgnoreSnapshot(state, action.snapshot)) return { ...state, isLoading: false };
      const next = mergeSnapshotState(state, action.snapshot);
      return { ...next, connection: { ...next.connection, lastPersistedSyncAt: Date.now() } };
    }
    case 'SET_AVAILABLE_PLAYERS': {
      const nextDirectory: Record<string, DraftPlayer> = { ...(state.playerDirectory ?? {}) };
      for (const player of action.players) {
        nextDirectory[String(player.id)] = player;
      }
      for (const player of action.draftedPlayers ?? []) {
        nextDirectory[String(player.id)] = player;
      }
      return {
        ...state,
        availablePlayers: excludeDraftedAvailablePlayers(action.players, state.picks),
        playerDirectory: nextDirectory,
        draftReadiness: action.draftReadiness ?? state.draftReadiness,
        selectedCategories: action.selectedCategories ?? state.selectedCategories,
        categoryDirections: action.categoryDirections ?? state.categoryDirections,
        positionLimits: action.positionLimits ?? state.positionLimits,
        seasonYear: action.seasonYear ?? state.seasonYear,
        statSeason: action.statSeason ?? state.statSeason,
        statSeasons: action.statSeasons ?? state.statSeasons,
        error: null,
      };
    }
    case 'SET_STAT_SEASON':
      return {
        ...state,
        statSeason: action.season,
        availablePlayers: [],
        playerDirectory: {},
        error: null,
      };
    case 'SET_WATCHLIST':
      return {
        ...state,
        watchlistItems: action.items,
        error: null,
      };
    case 'MERGE_WATCHLIST_ITEM':
      return {
        ...state,
        watchlistItems: mergeWatchlistItem(state.watchlistItems, action.item),
        error: null,
      };
    case 'REMOVE_WATCHLIST_ITEM':
      return {
        ...state,
        watchlistItems: removeWatchlistItem(state.watchlistItems, action.playerId),
        error: null,
      };
    case 'SET_WATCHLIST_PENDING':
      return {
        ...state,
        pendingWatchlistPlayerIds: setPendingPlayerId(
          state.pendingWatchlistPlayerIds,
          action.playerId,
          action.pending
        ),
      };
    case 'SET_PERSISTED_PICKS':
      return applyPersistedPicksState(state, action.picks);
    case 'APPLY_DELTAS': {
      let next = state;
      // Once v2 owns the room, shared v1 traffic is ignored. Picks read back from the database
      // still apply while the v2 socket is down, or the room would freeze until a reload.
      const acceptsAllDeltas =
        state.connection.protocol !== 2 ||
        (action.source === 'persisted' && state.connection.status !== 'connected');
      const deltas = acceptsAllDeltas
        ? action.deltas
        : action.deltas.filter((delta) => delta.type === 'QUEUE_UPDATED');
      // A persisted state patch that lands without opening a revision gap proves the board matches
      // the database now, which keeps picks open while the socket is down.
      let syncedFromDatabase = false;
      for (const d of deltas) {
        const applied = applyDelta(next, d);
        if (action.source === 'persisted' && d.type === 'STATE_PATCH' && applied !== next) {
          syncedFromDatabase = true;
        }
        next = applied;
      }
      if (syncedFromDatabase && !next.connection.needsResync) {
        return { ...next, connection: { ...next.connection, lastPersistedSyncAt: Date.now() } };
      }
      return next;
    }
    case 'APPLY_V2_COMMIT': {
      if (state.draft?.id && String(state.draft.id) !== action.draftId) {
        return {
          ...state,
          connection: { ...state.connection, status: 'reconnecting', needsResync: true },
        };
      }
      if (
        state.connection.protocol === 2 &&
        state.connection.generation !== undefined &&
        action.generation < state.connection.generation
      ) {
        return state;
      }

      let next = action.snapshot ? mergeSnapshotState(state, action.snapshot) : state;
      for (const delta of action.deltas) {
        if (
          delta.revision !== undefined &&
          next.connection.lastRevision !== undefined &&
          delta.revision < next.connection.lastRevision
        ) {
          return {
            ...state,
            connection: { ...state.connection, status: 'reconnecting', needsResync: true },
          };
        }
        const candidate = applyDelta(
          {
            ...next,
            connection: {
              ...next.connection,
              lastEventAt: undefined,
              lastRevision: undefined,
              needsResync: false,
            },
          },
          delta
        );
        if (candidate.connection.needsResync) {
          return {
            ...state,
            connection: { ...state.connection, status: 'reconnecting', needsResync: true },
          };
        }
        next = candidate;
      }
      const nextPickFeedback =
        next.pickFeedback?.status === 'submitting' &&
        next.picks.some((pick) => String(pick.player?.id) === String(next.pickFeedback?.playerId))
          ? null
          : next.pickFeedback;
      return {
        ...next,
        pickFeedback: nextPickFeedback,
        connection: {
          ...next.connection,
          status: 'connected',
          lastSequence: action.throughSequence,
          protocol: 2,
          generation: action.generation,
          draftId: action.draftId,
          needsResync: false,
          // A v2 baseline comes from the database, so the board stays trusted for a while if the
          // socket drops before the first poll lands.
          lastPersistedSyncAt: Date.now(),
        },
      };
    }
    case 'SET_CONNECTION':
      return {
        ...state,
        connection: { ...state.connection, status: action.status, latencyMs: action.latencyMs },
      };
    case 'SET_SAVING':
      return { ...state, isSaving: action.saving };
    case 'SET_LOADING':
      return { ...state, isLoading: action.loading };
    case 'SET_ERROR':
      return { ...state, error: action.error };
    case 'SET_PICK_FEEDBACK':
      // A late response for a player the room already shows as drafted must not resurrect feedback.
      if (
        action.feedback &&
        getDraftedPlayerIds(state.picks).has(String(action.feedback.playerId))
      ) {
        return state.pickFeedback === null ? state : { ...state, pickFeedback: null };
      }
      return { ...state, pickFeedback: action.feedback };
    case 'PICK_CONFIRM_TIMEOUT':
      // The timer belongs to one pick. A later failure, or another player's submit, is not its to clear.
      if (
        state.pickFeedback?.status !== 'submitting' ||
        String(state.pickFeedback.playerId) !== action.playerId
      ) {
        return state;
      }
      return { ...state, pickFeedback: null };
    case 'SET_START_FEEDBACK':
      return { ...state, startFeedback: action.feedback };
    default:
      return state;
  }
}
