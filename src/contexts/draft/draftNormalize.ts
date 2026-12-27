import { fetchApi } from '@/lib/api';
import type { DraftPickOwnershipEntry } from '@/lib/draftPickOwnership';
import { normalizeDraftPositionLimits, type DraftPositionLimits } from '@/lib/draftSettings';
import { getDraftPickCoordinate } from '@/lib/draftOrder';
import {
  DraftClockPayloadSchema,
  DraftRoomSnapshotPayloadSchema,
  type DraftClockPayload,
} from '@/services/realtime/draftStateWire';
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
  DraftDelta,
  DraftLiveState,
  DraftSnapshot,
  DraftWatchlistItem,
  LegacyDraftSnapshot,
} from './draftTypes';

/* -------------------------------- Utilities -------------------------------- */

export function toArray<T>(v: unknown): T[] {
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

type LegacyDraftPick = Partial<DraftPick> & { playerId?: string; pickNo?: number };

export function getDraftedPlayerIds(picks: DraftPick[]): Set<string> {
  return new Set(
    picks.map((pick) => String(pick.player?.id ?? (pick as LegacyDraftPick).playerId ?? ''))
  );
}

export function excludeDraftedAvailablePlayers(
  players: DraftPlayer[],
  picks: DraftPick[]
): DraftPlayer[] {
  const draftedPlayerIds = getDraftedPlayerIds(picks);
  return players.filter((player) => !draftedPlayerIds.has(String(player.id)));
}

export function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

export function firstPresent<T>(...values: T[]): T | undefined {
  return values.find((value) => value !== undefined && value !== null);
}

export function getParticipantDraftOrder(
  participant: Record<string, unknown>,
  member: Record<string, unknown>,
  index: number
): number {
  return (
    Number(firstPresent(participant.draftOrder, participant.slot, member.draftOrder, index + 1)) ||
    index + 1
  );
}

export function normalizeParticipant(participant: unknown, index: number): DraftParticipant {
  const participantRecord = asRecord(participant);
  const member = asRecord(firstPresent(participantRecord.member, participantRecord));
  const draftOrder = getParticipantDraftOrder(participantRecord, member, index);
  const timeRemaining = firstPresent(participantRecord.timeRemaining, member.timeRemaining);
  const queue = firstPresent(participantRecord.queue, member.queue);
  const teamName = firstPresent(member.teamName, participantRecord.teamName);
  const lastSeen = firstPresent(participantRecord.lastSeen, member.lastSeen, 0);

  return {
    id: String(firstPresent(member.id, participantRecord.id, `participant-${draftOrder}`)),
    userId: String(firstPresent(member.userId, participantRecord.userId, '')),
    displayName: String(
      firstPresent(member.displayName, participantRecord.displayName, `Team ${draftOrder}`)
    ),
    teamName: typeof teamName === 'string' ? teamName : undefined,
    draftOrder,
    isOnline: Boolean(firstPresent(participantRecord.isOnline, member.isOnline, false)),
    lastSeen: toOptionalDate(lastSeen) ?? new Date(0),
    isCurrentTurn: Boolean(
      firstPresent(participantRecord.isCurrentTurn, member.isCurrentTurn, false)
    ),
    timeRemaining: typeof timeRemaining === 'number' ? Number(timeRemaining) : undefined,
    queue: Array.isArray(queue) ? queue.map(String) : [],
  };
}

export function normalizeParticipants(raw: unknown): DraftParticipant[] {
  return toArray<unknown>(raw).map(normalizeParticipant);
}

export function normalizeWatchlistItem(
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
    notes: typeof source.notes === 'string' ? source.notes : undefined,
    createdAt: typeof source.createdAt === 'string' ? source.createdAt : undefined,
    updatedAt: typeof source.updatedAt === 'string' ? source.updatedAt : undefined,
    player: {
      id: String(firstPresent(playerSource.id, playerId)),
      name: String(firstPresent(playerSource.name, fallbackPlayer?.name, 'Unknown Player')),
      position: String(firstPresent(playerSource.position, fallbackPlayer?.position, 'NA')),
      club: String(firstPresent(playerSource.club, fallbackPlayer?.club, '')),
    },
  };
}

export function sortWatchlistItems(items: DraftWatchlistItem[]): DraftWatchlistItem[] {
  return items
    .slice()
    .sort((a, b) => Number(a?.rank ?? a?.priority ?? 0) - Number(b?.rank ?? b?.priority ?? 0));
}

export function mergeWatchlistItem(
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

export function removeWatchlistItem(
  items: DraftWatchlistItem[],
  playerId: string
): DraftWatchlistItem[] {
  return items.filter((item) => String(item.playerId) !== String(playerId));
}

export function setPendingPlayerId(ids: string[], playerId: string, pending: boolean): string[] {
  const id = String(playerId);
  const exists = ids.some((entry) => String(entry) === id);

  if (pending) return exists ? ids : [...ids, id];

  return ids.filter((entry) => String(entry) !== id);
}

export function participantQueueIncluded(raw: unknown): boolean {
  return toArray<unknown>(raw).some((participant) => {
    const record = asRecord(participant);
    const member = asRecord(record.member ?? record);
    return 'queue' in record || 'queue' in member;
  });
}

export function mergeParticipantQueues(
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

export function toOptionalDate(value: unknown): Date | undefined {
  if (!value) return undefined;
  const parsed = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

function normalizePickOwnerships(raw: unknown): DraftPickOwnershipEntry[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  return raw
    .map((item) => {
      if (!item || typeof item !== 'object') return null;
      const entry = item as Record<string, unknown>;
      const round = Number(entry.round);
      const originalSlot = Number(entry.originalSlot);
      const ownerMemberId = typeof entry.ownerMemberId === 'string' ? entry.ownerMemberId : '';
      if (
        !Number.isInteger(round) ||
        round <= 0 ||
        !Number.isInteger(originalSlot) ||
        originalSlot <= 0 ||
        !ownerMemberId
      ) {
        return null;
      }
      return { round, originalSlot, ownerMemberId };
    })
    .filter((entry): entry is DraftPickOwnershipEntry => entry !== null);
}

export function normalizeDraftCore(raw: unknown): DraftCore | null {
  if (!raw || typeof raw !== 'object') return null;
  if (
    !('id' in (raw as Record<string, unknown>)) ||
    !('currentPick' in (raw as Record<string, unknown>))
  ) {
    return null;
  }

  const source = raw as Record<string, unknown>;
  const settingsSource = asRecord(source.settings);
  const participants = toArray(source.participants);
  const pickOwnerships = normalizePickOwnerships(source.pickOwnerships);
  const overnightStart = settingsSource.overnightPauseStartHour ?? source.overnightPauseStartHour;
  const overnightEnd = settingsSource.overnightPauseEndHour ?? source.overnightPauseEndHour;

  return {
    ...source,
    ...(pickOwnerships !== undefined ? { pickOwnerships } : {}),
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
      name: String(settingsSource.name ?? source.name ?? 'Draft'),
      leagueId: String(settingsSource.leagueId ?? source.leagueId ?? ''),
      leagueSize: Number(settingsSource.leagueSize ?? participants.length),
      draftType: String(
        settingsSource.draftType ?? source.draftType ?? 'SNAKE'
      ) as DraftCore['settings']['draftType'],
      timePerPick: Number(settingsSource.timePerPick ?? source.timePerPick ?? 120),
      timeZone: String(settingsSource.timeZone ?? source.timeZone ?? 'Australia/Melbourne'),
      overnightPauseStartHour: typeof overnightStart === 'number' ? overnightStart : null,
      overnightPauseEndHour: typeof overnightEnd === 'number' ? overnightEnd : null,
      enableReminders: Boolean(settingsSource.enableReminders ?? true),
      totalRounds: Number(settingsSource.totalRounds ?? 0),
      rosterSize: Number(settingsSource.rosterSize ?? 0),
      startingLineup:
        settingsSource.startingLineup && typeof settingsSource.startingLineup === 'object'
          ? (settingsSource.startingLineup as Record<string, number>)
          : {},
      benchSize: Number(settingsSource.benchSize ?? 0),
      allowTrades: Boolean(settingsSource.allowTrades ?? false),
      pauseOnDisconnect: Boolean(settingsSource.pauseOnDisconnect ?? false),
      maxPauseDuration: Number(settingsSource.maxPauseDuration ?? 0),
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

export function getPickOrder(pick: LegacyDraftPick): number {
  return Number(pick.overall ?? pick.pickNo ?? 0);
}

export function normalizeSnapshot(raw?: DraftSnapshot | null): {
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
  includesTimePerPick: boolean;
  includesOvernightPause: boolean;
  includesPickOwnerships: boolean;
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
      includesTimePerPick: false,
      includesOvernightPause: false,
      includesPickOwnerships: false,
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
      settings: {
        timeZone: snapshot.state.timeZone,
        overnightPauseStartHour: snapshot.state.overnightPauseStartHour ?? null,
        overnightPauseEndHour: snapshot.state.overnightPauseEndHour ?? null,
      },
      schedulingVersion: snapshot.revision,
      serverNow: snapshot.serverNow,
      clock,
      pickStartedAt: clock.status === 'LIVE' ? clock.startedAt : null,
      pickDeadlineAt: clock.status === 'LIVE' ? clock.deadlineAt : null,
      pausedRemainingSeconds: clock.status === 'PAUSED' ? clock.remainingSeconds : null,
      participants: snapshot.state.participants,
      ...(snapshot.state.managerUserIds ? { managerUserIds: snapshot.state.managerUserIds } : {}),
      ...(snapshot.state.pickOwnerships !== undefined
        ? { pickOwnerships: snapshot.state.pickOwnerships }
        : {}),
      timePerPick: snapshot.state.timePerPick ?? clock.durationSeconds,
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
      includesTimePerPick: snapshot.state.timePerPick !== undefined,
      includesOvernightPause:
        snapshot.state.overnightPauseStartHour !== undefined ||
        snapshot.state.overnightPauseEndHour !== undefined,
      includesPickOwnerships: snapshot.state.pickOwnerships !== undefined,
      ts: Date.parse(snapshot.serverNow),
      revision: snapshot.revision,
      throughSequence: snapshot.throughSequence,
    };
  }

  const legacyRaw = raw as LegacyDraftSnapshot;
  const draftSource = asRecord(legacyRaw.draft ?? legacyRaw);
  const draftLike = normalizeDraftCore(draftSource);

  const participants = normalizeParticipants(legacyRaw.participants);
  const includesParticipantQueues = participantQueueIncluded(legacyRaw.participants);
  const includesPicks = 'picks' in legacyRaw;
  const includesAvailablePlayers = 'availablePlayers' in legacyRaw;
  const draftSourceSettings = asRecord(draftSource.settings);
  const includesDraftType = 'draftType' in draftSource || 'draftType' in draftSourceSettings;
  const includesTimePerPick = 'timePerPick' in draftSource || 'timePerPick' in draftSourceSettings;
  const includesOvernightPause =
    'overnightPauseStartHour' in draftSource ||
    'overnightPauseEndHour' in draftSource ||
    'overnightPauseStartHour' in draftSourceSettings ||
    'overnightPauseEndHour' in draftSourceSettings;
  const includesPickOwnerships = 'pickOwnerships' in draftSource;

  const picks = toArray<DraftPick>(legacyRaw.picks)
    .slice()
    .sort((a, b) => {
      return getPickOrder(a) - getPickOrder(b);
    });

  const pickedIds = new Set<string>(
    picks.map((pk) => String(pk.player?.id ?? (pk as LegacyDraftPick).playerId ?? ''))
  );

  const availablePlayers = toArray<DraftPlayer>(legacyRaw.availablePlayers).filter(
    (pl) => !pickedIds.has(String(pl.id))
  );
  const selectedCategories = toArray<FantasyCategoryKey>(legacyRaw.selectedCategories);
  const statSeason =
    typeof legacyRaw.statSeason === 'number' && Number.isFinite(legacyRaw.statSeason)
      ? legacyRaw.statSeason
      : null;
  const statSeasons = toArray<number>(legacyRaw.statSeasons).filter(
    (season) => typeof season === 'number' && Number.isFinite(season)
  );
  const draftReadiness = legacyRaw.draftReadiness ?? null;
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
    includesTimePerPick: Boolean(includesTimePerPick),
    includesOvernightPause: Boolean(includesOvernightPause),
    includesPickOwnerships: Boolean(includesPickOwnerships),
    ts: legacyRaw.ts ?? (clockResult.success ? Date.parse(clockResult.data.serverNow) : undefined),
    revision: clockResult.success ? clockResult.data.revision : normalizedRevision,
    throughSequence:
      typeof legacyRaw.throughSequence === 'number' ? legacyRaw.throughSequence : undefined,
  };
}

export function computeCurrentSlot(
  currentPick: number,
  teamCount: number,
  draftType: DraftCore['settings']['draftType']
): number | undefined {
  if (!Number.isInteger(currentPick) || currentPick <= 0 || teamCount <= 0) return undefined;

  return getDraftPickCoordinate(draftType, currentPick, teamCount).slot;
}

export function normalizeCommandPick(
  raw: unknown,
  participants: DraftParticipant[]
): DraftPick | null {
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
    isKeeper: Boolean(pick.isKeeper),
    madeAt: new Date(pick.madeAt ?? pick.timestamp ?? Date.now()),
    timeToMake: typeof pick.timeToMake === 'number' ? pick.timeToMake : undefined,
  };
}

export function preserveDraftLeagueAffiliation(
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

export function mergeSnapshotDraft(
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

export function getLatestPickMadeAtMs(picks: DraftPick[]): number | undefined {
  const latest = picks.reduce((max, pick) => {
    const madeAt = pick.madeAt instanceof Date ? pick.madeAt : new Date(pick.madeAt);
    const ts = madeAt.getTime();
    return Number.isFinite(ts) ? Math.max(max, ts) : max;
  }, 0);

  return latest > 0 ? latest : undefined;
}

export function getExpectedPersistedPickCount(draft: DraftCore | null): number {
  if (!draft) return 0;

  const summaryCount = Number(
    (draft as DraftCore & { picksSummary?: { count?: number } }).picksSummary?.count ?? 0
  );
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

export function shouldHydratePersistedPicks(draft: DraftCore | null, picks: DraftPick[]): boolean {
  return getExpectedPersistedPickCount(draft) > picks.length;
}

export function buildPersistedPickBackfillEndpoint(draftId: string, sinceMs?: number): string {
  if (!sinceMs) {
    return `drafts/${draftId}/picks?pageSize=100`;
  }

  return `drafts/${draftId}/picks?since=${encodeURIComponent(
    new Date(sinceMs).toISOString()
  )}&pageSize=100`;
}

export function isDraftReconciliationStatus(status: unknown): boolean {
  const normalizedStatus = String(status ?? '').toUpperCase();
  return (
    normalizedStatus === 'LIVE' ||
    normalizedStatus === 'IN_PROGRESS' ||
    normalizedStatus === 'PAUSED'
  );
}

export function getPersistedPickBackfillSinceMs(input: {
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

export function buildPersistedPickBackfillDeltas(input: {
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

export function buildDraftStateBackfillDelta(rawDraftState: unknown): DraftDelta | null {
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

export type AvailablePlayersHydration = {
  players: DraftPlayer[];
  draftedPlayers?: DraftPlayer[];
  selectedCategories: FantasyCategoryKey[];
  categoryDirections: Partial<Record<FantasyCategoryKey, CategoryDirection>>;
  /** The league's starter counts per line, for positional VORP. */
  positionLimits: DraftPositionLimits | null;
  statSeason: number | null;
  statSeasons: number[];
  draftReadiness: DraftOperationalReadiness | null;
};

export function toCategoryDirections(
  value: unknown
): Partial<Record<FantasyCategoryKey, CategoryDirection>> {
  if (!value || typeof value !== 'object') return {};
  return Object.fromEntries(
    Object.entries(value).filter(
      ([, direction]) => direction === 'HIGH_WINS' || direction === 'LOW_WINS'
    )
  ) as Partial<Record<FantasyCategoryKey, CategoryDirection>>;
}

// The first request is small so the room can paint quickly.
const FIRST_PAINT_PAGE_SIZE = 100;
// The second asks for the whole pool at once (the route's maximum). Reading the rest in small offset
// pages would lose a player each time a pick shortened the pool between two requests.
const FULL_POOL_PAGE_SIZE = 1000;

export async function loadAvailablePlayersHydration({
  draftId,
  statSeason,
  onFirstPage,
}: {
  draftId: string;
  statSeason?: number | null;
  onFirstPage?: (hydration: AvailablePlayersHydration) => void;
}): Promise<AvailablePlayersHydration> {
  const statSeasonQuery =
    typeof statSeason === 'number' ? `&statSeason=${encodeURIComponent(statSeason)}` : '';

  const fetchPage = async (page: number, pageSize: number) => {
    const res = await fetchApi(
      `drafts/${draftId}/players?page=${page}&pageSize=${pageSize}${statSeasonQuery}`,
      {
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache' },
      }
    );
    const players = toArray<DraftPlayer>(res?.data?.players ?? res?.players);
    const draftReadiness =
      (res?.data?.draftReadiness as DraftOperationalReadiness | null | undefined) ?? null;
    const hasMore = Boolean(res?.data?.pagination?.hasMore) && players.length > 0;
    return { res, players, draftReadiness, hasMore };
  };

  const startHydration = ({
    res,
    players,
    draftReadiness,
  }: Awaited<ReturnType<typeof fetchPage>>): AvailablePlayersHydration => ({
    players: [...players],
    draftedPlayers: toArray<DraftPlayer>(res?.data?.draftedPlayers),
    selectedCategories: toArray<FantasyCategoryKey>(
      res?.data?.selectedCategories ?? res?.selectedCategories
    ),
    categoryDirections: toCategoryDirections(res?.data?.categoryDirections),
    positionLimits: res?.data?.positionLimits
      ? normalizeDraftPositionLimits(res.data.positionLimits)
      : null,
    statSeason:
      typeof res?.data?.statSeason === 'number' ? res.data.statSeason : (statSeason ?? null),
    statSeasons: toArray<number>(res?.data?.statSeasons),
    draftReadiness,
  });

  const firstPage = await fetchPage(1, FIRST_PAINT_PAGE_SIZE);
  const firstHydration = startHydration(firstPage);
  if (firstPage.players.length > 0) {
    onFirstPage?.(firstHydration);
  }
  if (!firstPage.hasMore) return firstHydration;

  let current = await fetchPage(1, FULL_POOL_PAGE_SIZE);
  const hydration = startHydration(current);
  for (let page = 2; current.hasMore; page += 1) {
    current = await fetchPage(page, FULL_POOL_PAGE_SIZE);
    hydration.players.push(...current.players);
    hydration.draftReadiness = current.draftReadiness ?? hydration.draftReadiness;
  }

  return hydration;
}
