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
import { getDraftPickCoordinate } from '@/lib/draftOrder';
import {
  DraftClockPayloadSchema,
  DraftRoomSnapshotPayloadSchema,
  type DraftClockPayload,
  type DraftRoomSnapshotPayload,
} from '@/services/realtime/draftStateWire';
import {
  DraftRealtimeV2Client,
  toDraftRealtimeV2ClientDelta,
  type DraftRealtimeV2ClientCommit,
} from '@/services/realtime/draftRealtimeV2Client';
import type { DraftOperationalReadiness } from '@/types/draftReadiness';
import type { FantasyCategoryKey } from '@/types/fantasyCategories';
import type { CategoryDirection } from '@/types/leagues';
import type {
  DraftState as DraftCore,
  DraftPlayer,
  DraftPick,
  DraftParticipant,
} from '@/types/draft';

type ConnectionStatus = 'connected' | 'reconnecting' | 'disconnected';

export interface DraftLiveState {
  onClockTeamId?: string;
  currentPick?: number;
  isYourTurn?: boolean;
  clock?: DraftClockPayload;
  revision?: number;
  clockReceivedAt?: number;
}

export interface LegacyDraftSnapshot {
  draft: DraftCore | null;
  participants:
    DraftParticipant[] | Record<string, DraftParticipant> | Map<string, DraftParticipant>;
  picks: DraftPick[] | Record<string, DraftPick> | Map<string, DraftPick>;
  availablePlayers?: DraftPlayer[] | Record<string, DraftPlayer> | Map<string, DraftPlayer>;
  draftReadiness?: DraftOperationalReadiness | null;
  selectedCategories?: FantasyCategoryKey[] | null;
  statSeason?: number | null;
  statSeasons?: number[] | null;
  liveState?: DraftLiveState | null;
  ts?: number; // server event time (ms)
  throughSequence?: number;
}

export type DraftSnapshot = LegacyDraftSnapshot | DraftRoomSnapshotPayload;

type DraftDeltaType =
  'PICK_MADE' | 'PLAYER_REMOVED' | 'PLAYER_ADDED' | 'QUEUE_UPDATED' | 'STATE_PATCH' | 'SNAPSHOT';

export interface DraftDelta {
  type: DraftDeltaType;
  payload: any;
  ts?: number;
  revision?: number;
}

export interface DraftWatchlistItem {
  id: string;
  playerId: string;
  priority: number;
  rank: number;
  addedAt: string;
  notes?: string;
  createdAt?: string;
  updatedAt?: string;
  player: {
    id: string;
    name: string;
    position: string;
    club: string;
  };
}

interface DraftState {
  draft: DraftCore | null;
  participants: DraftParticipant[];
  picks: DraftPick[];
  availablePlayers: DraftPlayer[];
  draftReadiness: DraftOperationalReadiness | null;
  selectedCategories: FantasyCategoryKey[];
  /** The league's direction per selected category, from the player pool response. */
  categoryDirections: Partial<Record<FantasyCategoryKey, CategoryDirection>>;
  statSeason: number | null;
  statSeasons: number[];
  watchlistItems: DraftWatchlistItem[];
  pendingWatchlistPlayerIds: string[];
  liveState: DraftLiveState;
  connection: {
    status: ConnectionStatus;
    latencyMs?: number;
    lastEventAt?: number;
    lastRevision?: number;
    lastSequence?: number;
    protocol?: 1 | 2;
    generation?: number;
    draftId?: string;
    needsResync?: boolean;
    /** When a database read (snapshot or persisted-pick backfill) last brought the board up to date. */
    lastPersistedSyncAt?: number;
  };
  isLoading: boolean;
  isSaving: boolean;
  error: string | null;
  /** The manager's own pick command, scoped so a rejected pick never replaces the room. */
  pickFeedback: DraftPickFeedback | null;
  /** A failed start command, scoped so it never replaces the room. */
  startFeedback: { message: string } | null;
}

export interface DraftPickFeedback {
  status: 'submitting' | 'failed';
  playerId: string;
  playerName?: string;
  message?: string;
  /**
   * What the manager can do next: retry the same pick, refresh because the server may already have
   * saved it, or choose another player because this one is gone or it is not their turn.
   */
  recovery?: 'retry' | 'refresh' | 'choose-another';
}

interface DraftContextValue extends DraftState {
  draftId: string;
  userId: string;
  makePick: (playerId: string) => Promise<void>;
  startDraft: () => Promise<void>;
  /**
   * A commissioner makes the pick whose clock ran out with no expiry job to make it. Throws the
   * server's reason when it refuses (not overdue, already made, auto-pick off).
   */
  forceAutoPick: () => Promise<void>;
  updateQueue: (queue: string[]) => Promise<void>;
  addToWatchlist: (playerId: string) => Promise<void>;
  removeFromWatchlist: (playerId: string) => Promise<void>;
  toggleWatchlist: (playerId: string) => Promise<void>;
  isInWatchlist: (playerId: string) => boolean;
  forceRefresh: () => Promise<void>;
  /** Live updates keep failing or are switched off, so the room offers a reload. */
  liveUpdatesDown: boolean;
  setStatSeason: (season: number) => Promise<void>;
  canMakePick: boolean;
  /** On the clock in a live draft; unlike canMakePick it stays true while a pick is submitting. */
  isYourTurn: boolean;
  dismissPickFeedback: () => void;
  dismissStartFeedback: () => void;
}

const DraftContext = createContext<DraftContextValue | undefined>(undefined);
const PERSISTED_PICK_PAGE_SIZE = 200;
// Without the socket, a scheduled room reads the draft back this often so a start made elsewhere
// reaches it.
const SCHEDULED_DRAFT_POLL_INTERVAL_MS = 15_000;

/* -------------------------------- Utilities -------------------------------- */

function toArray<T>(v: unknown): T[] {
  if (Array.isArray(v)) return v as T[];
  if (v == null) return [];
  if (v instanceof Map) return Array.from(v.values()) as T[];
  if (typeof v === 'object') return Object.values(v as Record<string, T>);
  if (typeof v === 'string') {
    try {
      const parsed = JSON.parse(v);
      return Array.isArray(parsed) ? (parsed as T[]) : [];
    } catch {
      return [];
    }
  }
  return [];
}

export function shouldHydrateAvailablePlayers(players: DraftPlayer[]): boolean {
  return players.length === 0 || players.some((player) => typeof player.statlyZScore !== 'number');
}

export function shouldStartAvailablePlayerHydration(
  players: DraftPlayer[],
  isHydrating: boolean
): boolean {
  return !isHydrating && shouldHydrateAvailablePlayers(players);
}

export function excludeDraftedAvailablePlayers(
  players: DraftPlayer[],
  picks: DraftPick[]
): DraftPlayer[] {
  const draftedPlayerIds = getDraftedPlayerIds(picks);
  return players.filter((player) => !draftedPlayerIds.has(String(player.id)));
}

function asRecord(value: unknown): Record<string, any> {
  return value && typeof value === 'object' ? (value as Record<string, any>) : {};
}

function firstPresent<T>(...values: T[]): T | undefined {
  return values.find((value) => value !== undefined && value !== null);
}

function getParticipantDraftOrder(
  participant: Record<string, any>,
  member: Record<string, any>,
  index: number
): number {
  return (
    Number(firstPresent(participant.draftOrder, participant.slot, member.draftOrder, index + 1)) ||
    index + 1
  );
}

function normalizeParticipant(participant: any, index: number): DraftParticipant {
  const participantRecord = asRecord(participant);
  const member = asRecord(firstPresent(participantRecord.member, participantRecord));
  const draftOrder = getParticipantDraftOrder(participantRecord, member, index);
  const timeRemaining = firstPresent(participantRecord.timeRemaining, member.timeRemaining);
  const queue = firstPresent(participantRecord.queue, member.queue);

  return {
    id: String(firstPresent(member.id, participantRecord.id, `participant-${draftOrder}`)),
    userId: String(firstPresent(member.userId, participantRecord.userId, '')),
    displayName: String(
      firstPresent(member.displayName, participantRecord.displayName, `Team ${draftOrder}`)
    ),
    teamName: firstPresent(member.teamName, participantRecord.teamName),
    draftOrder,
    isOnline: Boolean(firstPresent(participantRecord.isOnline, member.isOnline, false)),
    lastSeen: new Date(firstPresent(participantRecord.lastSeen, member.lastSeen, 0)),
    isCurrentTurn: Boolean(
      firstPresent(participantRecord.isCurrentTurn, member.isCurrentTurn, false)
    ),
    timeRemaining: typeof timeRemaining === 'number' ? Number(timeRemaining) : undefined,
    queue: Array.isArray(queue) ? queue : [],
  };
}

function normalizeParticipants(raw: unknown): DraftParticipant[] {
  return toArray<any>(raw).map(normalizeParticipant);
}

function normalizeWatchlistItem(
  raw: unknown,
  fallbackPlayer?: DraftPlayer,
  fallbackPriority = 0
): DraftWatchlistItem | null {
  const source = asRecord(raw);
  const playerSource = asRecord(firstPresent(source.player, fallbackPlayer));
  const playerId = firstPresent(source.playerId, playerSource.id, fallbackPlayer?.id);

  if (!playerId) return null;

  const priority = Number(firstPresent(source.priority, source.rank, fallbackPriority));
  const normalizedPriority = Number.isFinite(priority) ? priority : fallbackPriority;

  return {
    id: String(firstPresent(source.id, `watchlist-${playerId}`)),
    playerId: String(playerId),
    priority: normalizedPriority,
    rank: normalizedPriority,
    addedAt: String(firstPresent(source.addedAt, source.createdAt, new Date().toISOString())),
    notes: source.notes ?? undefined,
    createdAt: source.createdAt,
    updatedAt: source.updatedAt,
    player: {
      id: String(firstPresent(playerSource.id, playerId)),
      name: String(firstPresent(playerSource.name, fallbackPlayer?.name, 'Unknown Player')),
      position: String(firstPresent(playerSource.position, fallbackPlayer?.position, 'NA')),
      club: String(firstPresent(playerSource.club, fallbackPlayer?.club, '')),
    },
  };
}

function sortWatchlistItems(items: DraftWatchlistItem[]): DraftWatchlistItem[] {
  return items
    .slice()
    .sort((a, b) => Number(a?.rank ?? a?.priority ?? 0) - Number(b?.rank ?? b?.priority ?? 0));
}

function mergeWatchlistItem(
  items: DraftWatchlistItem[],
  itemToMerge: DraftWatchlistItem
): DraftWatchlistItem[] {
  const mergedByPlayerId = new Map<string, DraftWatchlistItem>();

  for (const item of items) {
    mergedByPlayerId.set(String(item.playerId), item);
  }
  mergedByPlayerId.set(String(itemToMerge.playerId), itemToMerge);

  return sortWatchlistItems(Array.from(mergedByPlayerId.values()));
}

function removeWatchlistItem(items: DraftWatchlistItem[], playerId: string): DraftWatchlistItem[] {
  return items.filter((item) => String(item.playerId) !== String(playerId));
}

function setPendingPlayerId(ids: string[], playerId: string, pending: boolean): string[] {
  const id = String(playerId);
  const exists = ids.some((entry) => String(entry) === id);

  if (pending) return exists ? ids : [...ids, id];

  return ids.filter((entry) => String(entry) !== id);
}

function participantQueueIncluded(raw: unknown): boolean {
  return toArray<any>(raw).some((participant) => {
    const member = participant?.member ?? participant;
    return 'queue' in (participant ?? {}) || 'queue' in (member ?? {});
  });
}

function mergeParticipantQueues(
  nextParticipants: DraftParticipant[],
  previousParticipants: DraftParticipant[]
): DraftParticipant[] {
  const previousById = new Map(
    previousParticipants.map((participant) => [String(participant.id), participant.queue ?? []])
  );

  return nextParticipants.map((participant) => {
    const previousQueue = previousById.get(String(participant.id));
    return previousQueue ? { ...participant, queue: previousQueue } : participant;
  });
}

function toOptionalDate(value: unknown): Date | undefined {
  if (!value) return undefined;
  const parsed = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

function normalizeDraftCore(raw: unknown): DraftCore | null {
  if (!raw || typeof raw !== 'object') return null;
  if (
    !('id' in (raw as Record<string, unknown>)) ||
    !('currentPick' in (raw as Record<string, unknown>))
  ) {
    return null;
  }

  const source = raw as Record<string, any>;
  const participants = toArray(source.participants);

  return {
    ...source,
    id: String(source.id),
    leagueId: String(source.leagueId ?? ''),
    name: String(source.name ?? 'Draft'),
    status: String(source.status ?? 'LOBBY') as DraftCore['status'],
    currentPick: Number(source.currentPick ?? 0),
    totalPicks: Number(source.totalPicks ?? 0),
    round: Number(source.round ?? 0),
    direction: String(source.direction ?? 'FORWARD') as DraftCore['direction'],
    pickDeadlineAt: source.pickDeadlineAt ? (toOptionalDate(source.pickDeadlineAt) ?? null) : null,
    settings: {
      name: String(source.settings?.name ?? source.name ?? 'Draft'),
      leagueId: String(source.settings?.leagueId ?? source.leagueId ?? ''),
      leagueSize: Number(source.settings?.leagueSize ?? participants.length),
      draftType: String(
        source.settings?.draftType ?? source.draftType ?? 'SNAKE'
      ) as DraftCore['settings']['draftType'],
      timePerPick: Number(source.settings?.timePerPick ?? source.timePerPick ?? 120),
      timeZone: String(source.settings?.timeZone ?? 'Australia/Melbourne'),
      enableReminders: Boolean(source.settings?.enableReminders ?? true),
      totalRounds: Number(source.settings?.totalRounds ?? 0),
      rosterSize: Number(source.settings?.rosterSize ?? 0),
      startingLineup:
        source.settings?.startingLineup && typeof source.settings.startingLineup === 'object'
          ? source.settings.startingLineup
          : {},
      benchSize: Number(source.settings?.benchSize ?? 0),
      allowTrades: Boolean(source.settings?.allowTrades ?? false),
      autoPickEnabled: Boolean(source.settings?.autoPickEnabled ?? source.autoPickAllowed ?? true),
      pauseOnDisconnect: Boolean(source.settings?.pauseOnDisconnect ?? false),
      maxPauseDuration: Number(source.settings?.maxPauseDuration ?? 0),
    },
    createdAt: toOptionalDate(source.createdAt) ?? new Date(0),
    updatedAt: toOptionalDate(source.updatedAt) ?? new Date(0),
    lastActivity: toOptionalDate(source.lastActivity) ?? new Date(0),
    scheduledStart: toOptionalDate(source.scheduledStart),
    startedAt: toOptionalDate(source.startedAt),
    completedAt: toOptionalDate(source.completedAt),
    pausedAt: toOptionalDate(source.pausedAt),
    pausedBy: source.pausedBy ? String(source.pausedBy) : undefined,
  } as DraftCore;
}

function getPickOrder(pick: Partial<DraftPick>): number {
  return Number((pick as any).overall ?? (pick as any).pickNo ?? 0);
}

function normalizeSnapshot(raw?: DraftSnapshot | null): {
  draft: DraftCore | null;
  participants: DraftParticipant[];
  picks: DraftPick[];
  availablePlayers: DraftPlayer[];
  draftReadiness: DraftOperationalReadiness | null;
  selectedCategories: FantasyCategoryKey[];
  statSeason: number | null;
  statSeasons: number[];
  liveState: DraftLiveState;
  includesParticipantQueues: boolean;
  includesPicks: boolean;
  includesAvailablePlayers: boolean;
  includesDraftType: boolean;
  ts?: number;
  revision?: number;
  throughSequence?: number;
} {
  if (!raw) {
    return {
      draft: null,
      participants: [],
      picks: [],
      availablePlayers: [],
      draftReadiness: null,
      selectedCategories: [],
      statSeason: null,
      statSeasons: [],
      liveState: {},
      includesParticipantQueues: false,
      includesPicks: false,
      includesAvailablePlayers: false,
      includesDraftType: false,
    };
  }

  const canonicalResult = DraftRoomSnapshotPayloadSchema.safeParse(raw);
  if (canonicalResult.success) {
    const snapshot = canonicalResult.data;
    const participants = normalizeParticipants(snapshot.state.participants);
    const picks = snapshot.state.picks.flatMap((rawPick) => {
      const pick = normalizeCommandPick(rawPick, participants);
      return pick ? [pick] : [];
    });
    const clock = snapshot.state.clock;
    const draft = normalizeDraftCore({
      id: snapshot.draftId,
      leagueId: snapshot.leagueId,
      name: snapshot.state.name,
      status: snapshot.state.status,
      currentPick: snapshot.state.currentPick,
      totalPicks: snapshot.state.totalPicks,
      round: snapshot.state.round,
      direction: snapshot.state.direction,
      draftType: snapshot.state.draftType,
      settings: { timeZone: snapshot.state.timeZone },
      schedulingVersion: snapshot.revision,
      serverNow: snapshot.serverNow,
      clock,
      pickStartedAt: clock.status === 'LIVE' ? clock.startedAt : null,
      pickDeadlineAt: clock.status === 'LIVE' ? clock.deadlineAt : null,
      pausedRemainingSeconds: clock.status === 'PAUSED' ? clock.remainingSeconds : null,
      participants: snapshot.state.participants,
      ...(snapshot.state.managerUserIds ? { managerUserIds: snapshot.state.managerUserIds } : {}),
      ...(snapshot.state.autoPickAllowed !== undefined
        ? { autoPickAllowed: snapshot.state.autoPickAllowed }
        : {}),
      timePerPick: clock.durationSeconds,
    });

    return {
      draft,
      participants,
      picks,
      availablePlayers: [],
      draftReadiness: null,
      selectedCategories: [],
      statSeason: null,
      statSeasons: [],
      liveState: {
        currentPick: snapshot.state.currentPick,
        onClockTeamId: snapshot.state.onClockMemberId ?? undefined,
        clock,
        revision: snapshot.revision,
        clockReceivedAt: Date.now(),
      },
      includesParticipantQueues: false,
      includesPicks: true,
      includesAvailablePlayers: false,
      includesDraftType: snapshot.state.draftType !== undefined,
      ts: Date.parse(snapshot.serverNow),
      revision: snapshot.revision,
      throughSequence: snapshot.throughSequence,
    };
  }

  const legacyRaw = raw as LegacyDraftSnapshot;
  const draftSource = asRecord(legacyRaw.draft ?? legacyRaw);
  const draftLike = normalizeDraftCore(draftSource);

  const participants = normalizeParticipants((legacyRaw as any).participants);
  const includesParticipantQueues = participantQueueIncluded((legacyRaw as any).participants);
  const includesPicks = 'picks' in legacyRaw;
  const includesAvailablePlayers = 'availablePlayers' in legacyRaw;
  const includesDraftType =
    'draftType' in draftSource ||
    (draftSource.settings &&
      typeof draftSource.settings === 'object' &&
      'draftType' in draftSource.settings);

  const picks = toArray<DraftPick>(legacyRaw.picks)
    .slice()
    .sort((a, b) => {
      return getPickOrder(a) - getPickOrder(b);
    });

  const pickedIds = new Set<string>(
    picks.map((pk) => String((pk as any).player?.id ?? (pk as any).playerId))
  );

  const availablePlayers = toArray<DraftPlayer>(legacyRaw.availablePlayers).filter(
    (pl) => !pickedIds.has(String(pl.id))
  );
  const selectedCategories = toArray<FantasyCategoryKey>((legacyRaw as any).selectedCategories);
  const statSeason =
    typeof (legacyRaw as any).statSeason === 'number' &&
    Number.isFinite((legacyRaw as any).statSeason)
      ? (legacyRaw as any).statSeason
      : null;
  const statSeasons = toArray<number>((legacyRaw as any).statSeasons).filter(
    (season) => typeof season === 'number' && Number.isFinite(season)
  );
  const draftReadiness =
    ((legacyRaw as any).draftReadiness as DraftOperationalReadiness | null | undefined) ?? null;
  const clockResult = DraftClockPayloadSchema.safeParse(draftSource.clock);
  const revision = Number(draftSource.schedulingVersion ?? draftSource.revision);
  const normalizedRevision = Number.isInteger(revision) && revision >= 0 ? revision : undefined;

  return {
    draft: draftLike,
    participants,
    picks,
    availablePlayers,
    draftReadiness,
    selectedCategories,
    statSeason,
    statSeasons,
    liveState: {
      ...(legacyRaw.liveState ?? {}),
      ...(clockResult.success
        ? {
            clock: clockResult.data,
            revision: clockResult.data.revision,
            clockReceivedAt: Date.now(),
          }
        : {}),
    },
    includesParticipantQueues,
    includesPicks,
    includesAvailablePlayers,
    includesDraftType: Boolean(includesDraftType),
    ts: legacyRaw.ts ?? (clockResult.success ? Date.parse(clockResult.data.serverNow) : undefined),
    revision: clockResult.success ? clockResult.data.revision : normalizedRevision,
    throughSequence:
      typeof (legacyRaw as any).throughSequence === 'number'
        ? (legacyRaw as any).throughSequence
        : undefined,
  };
}

function computeCurrentSlot(
  currentPick: number,
  teamCount: number,
  draftType: DraftCore['settings']['draftType']
): number | undefined {
  if (!Number.isInteger(currentPick) || currentPick <= 0 || teamCount <= 0) return undefined;

  return getDraftPickCoordinate(draftType, currentPick, teamCount).slot;
}

function normalizeCommandPick(raw: unknown, participants: DraftParticipant[]): DraftPick | null {
  const pick = raw as Partial<DraftPick> & {
    player?: Partial<DraftPlayer>;
    member?: Partial<DraftPick['member']>;
    timestamp?: string | Date;
  };

  if (!pick?.id || !pick.player?.id || !pick.member?.id) {
    return null;
  }

  const participant = participants.find((entry) => String(entry.id) === String(pick.member?.id));

  return {
    id: String(pick.id),
    overall: Number(pick.overall ?? 0),
    round: Number(pick.round ?? 0),
    slot: Number(pick.slot ?? 0),
    player: {
      id: String(pick.player.id),
      name: String(pick.player.name ?? 'Unknown'),
      position: String(pick.player.position ?? 'NA'),
      club: String(pick.player.club ?? 'NA'),
      isAvailable: false,
      averagePoints:
        typeof pick.player.averagePoints === 'number' ? pick.player.averagePoints : undefined,
      avgPoints: typeof pick.player.avgPoints === 'number' ? pick.player.avgPoints : undefined,
      tier: typeof pick.player.tier === 'number' ? pick.player.tier : undefined,
      adp: typeof pick.player.adp === 'number' ? pick.player.adp : undefined,
      stats: pick.player.stats,
      statsTotal: pick.player.statsTotal,
      gamesPlayed:
        typeof pick.player.gamesPlayed === 'number' ? pick.player.gamesPlayed : undefined,
    },
    member: {
      id: String(pick.member.id),
      userId: String(pick.member.userId ?? participant?.userId ?? ''),
      displayName: String(pick.member.displayName ?? participant?.displayName ?? 'Unknown'),
      teamName: String(pick.member.teamName ?? participant?.teamName ?? ''),
    },
    auto: Boolean(pick.auto),
    madeAt: new Date(pick.madeAt ?? pick.timestamp ?? Date.now()),
    timeToMake: typeof pick.timeToMake === 'number' ? pick.timeToMake : undefined,
  };
}

function preserveDraftLeagueAffiliation(
  incomingDraft: DraftCore | null,
  currentDraft: DraftCore | null
): DraftCore | null {
  if (!incomingDraft || !currentDraft?.leagueId || incomingDraft.leagueId) {
    return incomingDraft;
  }

  return {
    ...incomingDraft,
    leagueId: currentDraft.leagueId,
    settings: {
      ...incomingDraft.settings,
      leagueId:
        incomingDraft.settings?.leagueId ||
        currentDraft.settings?.leagueId ||
        currentDraft.leagueId,
    },
  };
}

function mergeSnapshotDraft(
  incomingDraft: DraftCore | null,
  currentDraft: DraftCore | null
): DraftCore | null {
  const affiliatedDraft = preserveDraftLeagueAffiliation(incomingDraft, currentDraft);
  if (!affiliatedDraft || !currentDraft) return affiliatedDraft;

  return normalizeDraftCore({
    ...currentDraft,
    ...affiliatedDraft,
    settings: {
      ...currentDraft.settings,
      ...affiliatedDraft.settings,
    },
  });
}

function getLatestPickMadeAtMs(picks: DraftPick[]): number | undefined {
  const latest = picks.reduce((max, pick) => {
    const madeAt = pick.madeAt instanceof Date ? pick.madeAt : new Date(pick.madeAt);
    const ts = madeAt.getTime();
    return Number.isFinite(ts) ? Math.max(max, ts) : max;
  }, 0);

  return latest > 0 ? latest : undefined;
}

function getExpectedPersistedPickCount(draft: DraftCore | null): number {
  if (!draft) return 0;

  const summaryCount = Number((draft as any).picksSummary?.count ?? 0);
  if (Number.isFinite(summaryCount) && summaryCount > 0) {
    return summaryCount;
  }

  const totalPicks = Number(draft.totalPicks ?? 0);
  const currentPick = Number(draft.currentPick ?? 0);
  const status = String(draft.status ?? '').toUpperCase();

  if (status === 'COMPLETED') {
    return Number.isFinite(totalPicks) && totalPicks > 0
      ? totalPicks
      : Math.max(0, currentPick - 1);
  }

  if (status === 'LIVE' || status === 'IN_PROGRESS' || status === 'PAUSED') {
    const completedPicks = Math.max(0, currentPick - 1);
    return Number.isFinite(totalPicks) && totalPicks > 0
      ? Math.min(completedPicks, totalPicks)
      : completedPicks;
  }

  return 0;
}

function shouldHydratePersistedPicks(draft: DraftCore | null, picks: DraftPick[]): boolean {
  return getExpectedPersistedPickCount(draft) > picks.length;
}

function buildPersistedPickBackfillEndpoint(draftId: string, sinceMs?: number): string {
  if (!sinceMs) {
    return `drafts/${draftId}/picks?pageSize=100`;
  }

  return `drafts/${draftId}/picks?since=${encodeURIComponent(
    new Date(sinceMs).toISOString()
  )}&pageSize=100`;
}

function isDraftReconciliationStatus(status: unknown): boolean {
  const normalizedStatus = String(status ?? '').toUpperCase();
  return (
    normalizedStatus === 'LIVE' ||
    normalizedStatus === 'IN_PROGRESS' ||
    normalizedStatus === 'PAUSED'
  );
}

function getPersistedPickBackfillSinceMs(input: {
  draft: DraftCore;
  picks: DraftPick[];
  lastEventAt?: number;
}): number | undefined {
  const shouldLoadInitialPersistedPicks =
    input.picks.length === 0 && Number(input.draft.currentPick ?? 0) > 1;

  if (shouldLoadInitialPersistedPicks) {
    return undefined;
  }

  const sinceMs = getLatestPickMadeAtMs(input.picks) ?? input.lastEventAt;
  return sinceMs !== undefined && Number.isFinite(sinceMs) ? sinceMs : undefined;
}

function buildPersistedPickBackfillDeltas(input: {
  rawPicks: unknown[];
  existingPicks: DraftPick[];
  participants: DraftParticipant[];
  lastEventAt?: number;
  loadInitialPicks: boolean;
}): DraftDelta[] {
  const existingPickIds = new Set(input.existingPicks.map((pick) => String(pick.id)));

  return input.rawPicks.flatMap((rawPick) => {
    const pick = normalizeCommandPick(rawPick, input.participants);
    if (!pick || existingPickIds.has(String(pick.id))) return [];

    const madeAtMs = pick.madeAt.getTime();
    const ts = input.loadInitialPicks
      ? Math.max(Number.isFinite(madeAtMs) ? madeAtMs : 0, input.lastEventAt ?? 0, Date.now())
      : Number.isFinite(madeAtMs)
        ? madeAtMs
        : Date.now();

    return [
      {
        type: 'PICK_MADE' as const,
        payload: { pick },
        ts,
      },
    ];
  });
}

function buildDraftStateBackfillDelta(rawDraftState: unknown): DraftDelta | null {
  const source = asRecord(rawDraftState);
  const draftPatch: Partial<DraftCore> & {
    schedulingVersion?: number;
    clock?: DraftClockPayload;
  } = {};
  const livePatch: DraftLiveState = {};
  const clockResult = DraftClockPayloadSchema.safeParse(source.clock);

  if (typeof source.currentPick === 'number' && Number.isFinite(source.currentPick)) {
    draftPatch.currentPick = source.currentPick;
    livePatch.currentPick = source.currentPick;
  }

  if (typeof source.status === 'string') {
    draftPatch.status = source.status as DraftCore['status'];
  }

  if (typeof source.round === 'number' && Number.isFinite(source.round)) {
    draftPatch.round = source.round;
  }

  if (typeof source.direction === 'string') {
    draftPatch.direction = source.direction as DraftCore['direction'];
  }

  if ('pickDeadlineAt' in source) {
    draftPatch.pickDeadlineAt = source.pickDeadlineAt
      ? (toOptionalDate(source.pickDeadlineAt) ?? null)
      : null;
  }

  if (clockResult.success) {
    draftPatch.clock = clockResult.data;
    draftPatch.schedulingVersion = clockResult.data.revision;
    draftPatch.status = clockResult.data.status as DraftCore['status'];
    draftPatch.pickDeadlineAt =
      clockResult.data.status === 'LIVE' ? new Date(clockResult.data.deadlineAt) : null;
    livePatch.clock = clockResult.data;
    livePatch.revision = clockResult.data.revision;
    livePatch.clockReceivedAt = Date.now();
  }

  if (Object.keys(draftPatch).length === 0 && Object.keys(livePatch).length === 0) {
    return null;
  }

  return {
    type: 'STATE_PATCH',
    payload: {
      draft: draftPatch,
      liveState: livePatch,
    },
    ts: clockResult.success ? Date.parse(clockResult.data.serverNow) : Date.now(),
    revision: clockResult.success ? clockResult.data.revision : undefined,
  };
}

type AvailablePlayersHydration = {
  players: DraftPlayer[];
  selectedCategories: FantasyCategoryKey[];
  categoryDirections: Partial<Record<FantasyCategoryKey, CategoryDirection>>;
  statSeason: number | null;
  statSeasons: number[];
  draftReadiness: DraftOperationalReadiness | null;
};

function toCategoryDirections(
  value: unknown
): Partial<Record<FantasyCategoryKey, CategoryDirection>> {
  if (!value || typeof value !== 'object') return {};
  return Object.fromEntries(
    Object.entries(value).filter(
      ([, direction]) => direction === 'HIGH_WINS' || direction === 'LOW_WINS'
    )
  ) as Partial<Record<FantasyCategoryKey, CategoryDirection>>;
}

async function loadAvailablePlayersHydration({
  draftId,
  statSeason,
  onFirstPage,
}: {
  draftId: string;
  statSeason?: number | null;
  onFirstPage?: (hydration: AvailablePlayersHydration) => void;
}): Promise<AvailablePlayersHydration> {
  const pageSize = 100;
  const statSeasonQuery =
    typeof statSeason === 'number' ? `&statSeason=${encodeURIComponent(statSeason)}` : '';
  const hydration: AvailablePlayersHydration = {
    players: [],
    selectedCategories: [],
    categoryDirections: {},
    statSeason: statSeason ?? null,
    statSeasons: [],
    draftReadiness: null,
  };

  for (let page = 1, hasMore = true; hasMore; page += 1) {
    const res = await fetchApi(
      `drafts/${draftId}/players?page=${page}&pageSize=${pageSize}${statSeasonQuery}`,
      {
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache' },
      }
    );
    const players = toArray<DraftPlayer>(res?.data?.players ?? res?.players);

    hydration.draftReadiness =
      (res?.data?.draftReadiness as DraftOperationalReadiness | null | undefined) ??
      hydration.draftReadiness;

    if (page === 1) {
      hydration.selectedCategories = toArray<FantasyCategoryKey>(
        res?.data?.selectedCategories ?? res?.selectedCategories
      );
      hydration.categoryDirections = toCategoryDirections(res?.data?.categoryDirections);
      hydration.statSeason =
        typeof res?.data?.statSeason === 'number' ? res.data.statSeason : hydration.statSeason;
      hydration.statSeasons = toArray<number>(res?.data?.statSeasons);
    }

    if (players.length > 0) {
      hydration.players.push(...players);
    }

    if (page === 1 && players.length > 0) {
      onFirstPage?.({ ...hydration, players: [...hydration.players] });
    }

    hasMore = Boolean(res?.data?.pagination?.hasMore) && players.length > 0;
  }

  return hydration;
}

/* --------------------------------- Reducer --------------------------------- */

type Action =
  | { type: 'SET_SNAPSHOT'; snapshot: ReturnType<typeof normalizeSnapshot> }
  | {
      type: 'SET_AVAILABLE_PLAYERS';
      players: DraftPlayer[];
      selectedCategories?: FantasyCategoryKey[];
      categoryDirections?: Partial<Record<FantasyCategoryKey, CategoryDirection>>;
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
  | { type: 'SET_START_FEEDBACK'; feedback: { message: string } | null };

type NormalizedDraftSnapshot = ReturnType<typeof normalizeSnapshot>;

function shouldIgnoreSnapshot(state: DraftState, snapshot: NormalizedDraftSnapshot): boolean {
  const lastRevision = state.connection.lastRevision;
  if (snapshot.revision !== undefined && lastRevision !== undefined) {
    return snapshot.revision < lastRevision;
  }

  const incomingTs = snapshot.ts;
  const lastEventAt = state.connection.lastEventAt ?? 0;
  return Boolean(incomingTs && incomingTs < lastEventAt);
}

function applySnapshotState(state: DraftState, snapshot: NormalizedDraftSnapshot): DraftState {
  if (shouldIgnoreSnapshot(state, snapshot)) {
    return { ...state, isLoading: false };
  }

  return mergeSnapshotState(state, snapshot);
}

function mergeSnapshotState(state: DraftState, snapshot: NormalizedDraftSnapshot): DraftState {
  const incomingDraft =
    !snapshot.includesDraftType && snapshot.draft && state.draft
      ? {
          ...snapshot.draft,
          settings: {
            ...snapshot.draft.settings,
            draftType: state.draft.settings.draftType,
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
  const availablePlayers = excludeDraftedAvailablePlayers(
    snapshot.includesAvailablePlayers ? snapshot.availablePlayers : state.availablePlayers,
    picks
  );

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
      needsResync: false,
    },
  };
}

function mergePersistedPicks(existing: DraftPick[], incoming: DraftPick[]): DraftPick[] {
  const picksById = new Map<string, DraftPick>();
  for (const pick of existing) picksById.set(String(pick.id), pick);
  for (const pick of incoming) picksById.set(String(pick.id), pick);
  return Array.from(picksById.values()).sort((a, b) => getPickOrder(a) - getPickOrder(b));
}

/** Maps a failed pick command to what the room tells the manager and the recovery it offers. */
function describePickFailure(err: unknown): {
  message: string;
  recovery: NonNullable<DraftPickFeedback['recovery']>;
} {
  const status = (err as { status?: unknown } | null)?.status;
  if (status === 409) {
    return { message: 'That player was just drafted by someone else.', recovery: 'choose-another' };
  }
  if (status === 423) return { message: 'Not your turn to pick.', recovery: 'choose-another' };
  // Without a 4xx rejection (a timeout, network loss or 5xx) the server may already have saved the
  // pick, so resubmitting could fail confusingly; refresh to check instead.
  if (typeof status !== 'number' || status >= 500) {
    return {
      message: 'We could not confirm whether your pick was saved. Refresh the room to check.',
      recovery: 'refresh',
    };
  }
  const message = err instanceof Error && err.message ? err.message : 'Failed to make pick';
  return { message, recovery: 'retry' };
}

function getDraftedPlayerIds(picks: DraftPick[]): Set<string> {
  return new Set(picks.map((pick) => String((pick as any).player?.id ?? (pick as any).playerId)));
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

function reconcileParticipantQueues(
  participants: DraftParticipant[],
  picks: DraftPick[]
): DraftParticipant[] {
  return participants.map((participant) => ({
    ...participant,
    queue: reconcileQueueWithPicks(participant.queue, picks),
  }));
}

function applyPersistedPicksState(state: DraftState, incomingPicks: DraftPick[]): DraftState {
  const picks = mergePersistedPicks(state.picks, incomingPicks);
  const draftedPlayerIds = getDraftedPlayerIds(picks);

  return {
    ...state,
    picks,
    participants: reconcileParticipantQueues(state.participants, picks),
    availablePlayers: state.availablePlayers.filter(
      (player) => !draftedPlayerIds.has(String(player.id))
    ),
    error: null,
  };
}

function applyDelta(state: DraftState, delta: DraftDelta): DraftState {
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
      const pid = String((pick as any).player?.id ?? (pick as any).playerId);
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
        (memberId && String((m as any).id) === String(memberId)) ||
        (userId && String((m as any).userId) === String(userId))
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
      return {
        ...next,
        draft:
          draftPatch && next.draft
            ? normalizeDraftCore({ ...next.draft, ...draftPatch })
            : draftPatch
              ? normalizeDraftCore(draftPatch)
              : next.draft,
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

function reducer(state: DraftState, action: Action): DraftState {
  switch (action.type) {
    case 'SET_SNAPSHOT': {
      // A connected v2 socket owns the room. Once it drops, a database snapshot is the only way to
      // clear a pending resync, so it applies like a persisted pick does.
      if (state.connection.protocol === 2 && state.connection.status === 'connected') return state;
      if (shouldIgnoreSnapshot(state, action.snapshot)) return { ...state, isLoading: false };
      const next = mergeSnapshotState(state, action.snapshot);
      return { ...next, connection: { ...next.connection, lastPersistedSyncAt: Date.now() } };
    }
    case 'SET_AVAILABLE_PLAYERS':
      return {
        ...state,
        availablePlayers: excludeDraftedAvailablePlayers(action.players, state.picks),
        draftReadiness: action.draftReadiness ?? state.draftReadiness,
        selectedCategories: action.selectedCategories ?? state.selectedCategories,
        categoryDirections: action.categoryDirections ?? state.categoryDirections,
        statSeason: action.statSeason ?? state.statSeason,
        statSeasons: action.statSeasons ?? state.statSeasons,
        error: null,
      };
    case 'SET_STAT_SEASON':
      return {
        ...state,
        statSeason: action.season,
        availablePlayers: [],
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
      return {
        ...next,
        connection: {
          ...next.connection,
          status: 'connected',
          lastSequence: action.throughSequence,
          protocol: 2,
          generation: action.generation,
          draftId: action.draftId,
          needsResync: false,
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
    case 'SET_START_FEEDBACK':
      return { ...state, startFeedback: action.feedback };
    default:
      return state;
  }
}

/* ----------------------- Socket join + backfill (hook) ---------------------- */
/** Minimal, resilient socket wiring (join, backfill, deltas). */
function useDraftSocket(opts: {
  socket: ReturnType<typeof useSocket>;
  draftId: string;
  onSnapshot: (snap: DraftSnapshot) => void;
  onDelta: (delta: DraftDelta) => void;
  onV2Commit: (commit: DraftRealtimeV2ClientCommit) => void;
  setStatus: (s: ConnectionStatus) => void;
  onReconnect: () => void;
}) {
  const { socket, draftId, onSnapshot, onDelta, onV2Commit, setStatus, onReconnect } = opts;
  const joinedDraftIdRef = useRef<string | null>(null);
  const onReconnectRef = useRef(onReconnect);
  const onV2CommitRef = useRef(onV2Commit);

  useEffect(() => {
    onReconnectRef.current = onReconnect;
  }, [onReconnect]);

  useEffect(() => {
    onV2CommitRef.current = onV2Commit;
  }, [onV2Commit]);

  useEffect(() => {
    if (!socket) return;

    let disposed = false;
    let v1Owned = false;
    let refreshPrivateStateAfterBaseline = false;
    let joinTimeout: ReturnType<typeof setTimeout> | null = null;
    let retryTimeout: ReturnType<typeof setTimeout> | null = null;
    let requestV2Join = () => undefined;

    const clearJoinTimeout = () => {
      if (!joinTimeout) return;
      clearTimeout(joinTimeout);
      joinTimeout = null;
    };
    const scheduleRetry = () => {
      if (retryTimeout || disposed) return;
      retryTimeout = setTimeout(() => {
        retryTimeout = null;
        if (!disposed && socket.connected) requestV2Join();
      }, 500);
    };
    const v2Client = new DraftRealtimeV2Client({
      onCommit: (commit) => onV2CommitRef.current(commit),
      onResyncRequired: () => {
        setStatus('reconnecting');
        scheduleRetry();
      },
    });

    const joinV1 = () => {
      v1Owned = true;
      socket.emit('draft:join', { draftId, realtimeProtocols: [1] });
    };
    const fallbackToV1 = (generation: number) => {
      const abandoned = v2Client.abandon(generation);
      if (!abandoned) return;
      socket.emit('draft:leave:v2', abandoned);
      joinV1();
    };

    requestV2Join = () => {
      clearJoinTimeout();
      if (retryTimeout) {
        clearTimeout(retryTimeout);
        retryTimeout = null;
      }
      const isReconnect = joinedDraftIdRef.current === draftId;
      joinedDraftIdRef.current = draftId;
      refreshPrivateStateAfterBaseline ||= isReconnect;
      setStatus(isReconnect ? 'reconnecting' : 'disconnected');
      if (v1Owned) {
        joinV1();
        return;
      }
      const generation = v2Client.begin(draftId);
      v2Client.markJoinSent(generation);

      joinTimeout = setTimeout(() => {
        joinTimeout = null;
        if (disposed || generation !== v2Client.getGeneration()) return;
        if (!v2Client.isV2Owned()) {
          fallbackToV1(generation);
          return;
        }
        scheduleRetry();
      }, 1500);

      socket.emit('draft:join:v2', { draftId, generation }, (acknowledgement: unknown) => {
        if (disposed) return;
        const outcome = v2Client.acceptJoinAcknowledgement(acknowledgement, generation);
        if (outcome.status !== 'stale' && generation === v2Client.getGeneration()) {
          clearJoinTimeout();
        }
        if (outcome.status === 'ready') {
          setStatus('connected');
          if (refreshPrivateStateAfterBaseline) {
            refreshPrivateStateAfterBaseline = false;
            onReconnectRef.current();
          }
          return;
        }
        if (outcome.status === 'fallback') {
          fallbackToV1(generation);
          return;
        }
        if (outcome.status === 'resync') {
          setStatus('reconnecting');
          scheduleRetry();
          return;
        }
        if (outcome.status === 'failed') {
          setStatus(outcome.acknowledgement.retryable ? 'reconnecting' : 'disconnected');
          if (outcome.acknowledgement.retryable) scheduleRetry();
        }
      });
    };

    // A v1 fallback lasts for one connection. A join that was only slow (a cold start or a busy
    // database) must not keep the tab on the v1 timestamp protocol, so each new connection asks
    // for v2 again; a server that answers with a fallback simply grants v1 again.
    const onConnect = () => {
      v1Owned = false;
      requestV2Join();
    };
    const onDisconnect = () => setStatus('disconnected');
    const onReconnecting = () => setStatus('reconnecting');

    const handleV2Event = (value: unknown) => v2Client.receive(value);
    const handleSnapshot = (snap: DraftSnapshot) => {
      if (!v1Owned) return;
      onSnapshot(snap);
      setStatus('connected');
      if (refreshPrivateStateAfterBaseline) {
        refreshPrivateStateAfterBaseline = false;
        onReconnectRef.current();
      }
    };
    const handleDelta = (delta: DraftDelta) => {
      if (v1Owned) onDelta(delta);
    };
    const handleBackfill = (deltas: DraftDelta[] = []) => {
      if (!v1Owned) return;
      for (const delta of deltas) onDelta(delta);
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState !== 'visible') return;
      setStatus('reconnecting');
      if (socket.connected) requestV2Join();
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.io?.on?.('reconnect_attempt', onReconnecting);

    // Register the live v2 listener before requesting a baseline so racing events are buffered.
    socket.on('draft:event:v2', handleV2Event);
    socket.on('draft:snapshot', handleSnapshot);
    socket.on('draft:delta', handleDelta);
    socket.on('draft:backfill', handleBackfill);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    if (socket.connected) requestV2Join();

    return () => {
      disposed = true;
      clearJoinTimeout();
      if (retryTimeout) clearTimeout(retryTimeout);
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.io?.off?.('reconnect_attempt', onReconnecting);

      socket.off('draft:event:v2', handleV2Event);
      socket.off('draft:snapshot', handleSnapshot);
      socket.off('draft:delta', handleDelta);
      socket.off('draft:backfill', handleBackfill);
      document.removeEventListener('visibilitychange', handleVisibilityChange);

      try {
        if (v2Client.getPhase() !== 'idle') {
          socket.emit('draft:leave:v2', {
            draftId,
            generation: v2Client.getGeneration(),
          });
        } else {
          socket.emit('draft:leave', { draftId });
        }
      } catch {
        /* noop */
      }
    };
  }, [socket, draftId, onSnapshot, onDelta, setStatus]);
}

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

  const [state, dispatch] = useReducer(reducer, initial);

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
      if (availablePlayersHydratingRef.current && !force) return;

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
  useDraftSocket({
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
    if (
      !state.draft ||
      !shouldStartAvailablePlayerHydration(
        state.availablePlayers,
        availablePlayersHydratingRef.current
      )
    ) {
      return;
    }
    void hydrateAvailablePlayers(state.statSeason);
  }, [state.draft, state.availablePlayers, state.statSeason, hydrateAvailablePlayers]);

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
      if (!silent) dispatch({ type: 'SET_LOADING', loading: true });
      try {
        const res = await fetchApi(`drafts/${draftId}`);
        const snap = normalizeSnapshot(res?.data ?? res);
        if (!isMounted.current) return;
        dispatch({ type: 'SET_SNAPSHOT', snapshot: snap });
        if (
          !silent &&
          snap.draft &&
          shouldStartAvailablePlayerHydration(
            snap.availablePlayers,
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
        if (isMounted.current && !silent) dispatch({ type: 'SET_LOADING', loading: false });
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

  useEffect(() => {
    if (!state.connection.needsResync) return;
    void forceRefresh();
  }, [forceRefresh, state.connection.needsResync]);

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

      if (!draftStateDelta) {
        await forceRefresh();
      }
    } catch {
      // Socket delivery is still primary; persisted-pick polling is a silent catch-up path.
    }
  }, [
    draftId,
    forceRefresh,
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

    return () => window.clearInterval(intervalId);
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

  const makePick = useCallback(
    async (playerId: string) => {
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
      try {
        const res = await fetchApi(`drafts/${draftId}/picks`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ playerId }),
        });
        const pick = normalizeCommandPick(res?.data?.pick ?? res?.pick, state.participants);
        if (pick) {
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
          dispatch({ type: 'APPLY_DELTAS', deltas: [delta] });
          dispatch({ type: 'SET_PICK_FEEDBACK', feedback: null });
        } else if (isMounted.current) {
          failPick(
            'The pick was sent but the room did not receive confirmation. Refresh the room.',
            'refresh',
            player.name
          );
        }
      } catch (err: any) {
        if (isMounted.current) {
          const { message, recovery } = describePickFailure(err);
          failPick(message, recovery, player.name);
        }
      } finally {
        if (isMounted.current) dispatch({ type: 'SET_SAVING', saving: false });
      }
    },
    [draftId, invalidatePrivateStateHydration, state.availablePlayers, state.participants]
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
        dispatch({
          type: 'SET_ERROR',
          error: 'Player is not available to add to watchlist',
        });
        return;
      }

      if (!memberId) {
        dispatch({
          type: 'SET_ERROR',
          error: 'Unable to identify your draft membership',
        });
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
        if (isMounted.current) {
          dispatch({
            type: 'SET_ERROR',
            error: err?.message ?? 'Failed to add player to watchlist',
          });
        }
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
        dispatch({
          type: 'SET_ERROR',
          error: 'Unable to identify your draft membership',
        });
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
        if (isMounted.current) {
          dispatch({
            type: 'SET_ERROR',
            error: err?.message ?? 'Failed to remove player from watchlist',
          });
        }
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

  const canMakePick = Boolean(state.liveState?.isYourTurn) || (isYourTurn && !state.isSaving);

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
