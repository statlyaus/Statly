import { DraftStatus, type Prisma, type PrismaClient } from '@prisma/client';

import { prisma as defaultPrisma } from '@/lib/prisma';
import { normalizeDraftPositionLimits } from '@/lib/draftSettings';
import {
  calculateDraftCapacity,
  countActiveDraftPlayersByPosition,
  type DraftCapacity,
} from '@/server/draft/domain/draftCapacity';
import { ACTIVE_SEASON_DRAFT, activeSeasonDraftOf } from '@/server/draft/activeSeasonDraft';
import { isActivePrismaMembership } from '@/server/leagues/activeMembership';
import { MIN_LEAGUE_TEAMS } from '@/server/leagues/leagueCapacity';
import { getLeagueFormatDraftBlockers, splitDraftingMembers } from '@/server/leagues/leagueFormat';
import type { DraftOperationalReadiness, DraftReadinessBlocker } from '@/types/draftReadiness';

type ReadinessClient = Pick<PrismaClient, 'league' | 'player'> | Prisma.TransactionClient;

type LeagueWithReadinessData = Prisma.LeagueGetPayload<{
  include: {
    settings: true;
    members: { where: { isActive: true }; orderBy: [{ draftSlot: 'asc' }, { joinedAt: 'asc' }] };
    drafts: typeof ACTIVE_SEASON_DRAFT & { include: { orders: true } };
  };
}>;

export interface DraftReadinessInput {
  leagueId: string;
  now?: Date;
}

function buildMissingLeagueReadiness(leagueId: string): DraftOperationalReadiness {
  return {
    leagueId,
    draftId: null,
    status: 'blocked',
    scheduledStartAt: null,
    roomOpenedAt: null,
    memberCount: 0,
    rosterSpots: 0,
    totalPicks: 0,
    playerPool: {
      availableCount: 0,
      hasPlayers: false,
    },
    lifecycle: {
      shouldBeOpen: false,
      canEnterRoom: false,
      canStartClock: false,
      isRunning: false,
      isComplete: false,
    },
    blockers: [{ id: 'league_not_found', code: 'league_not_found', message: 'League not found.' }],
  };
}

function buildBlockers(input: {
  league: LeagueWithReadinessData;
  capacity: DraftCapacity;
  drafterCount: number;
}): DraftReadinessBlocker[] {
  const { league, capacity, drafterCount } = input;
  const draft = activeSeasonDraftOf(league);
  const blockers: DraftReadinessBlocker[] = [];

  if (!league.settings) {
    blockers.push({
      id: 'settings_missing',
      code: 'settings_missing',
      message: 'Draft settings must be saved before the room can open.',
    });
    return blockers;
  }

  if (!league.settings.startAt) {
    blockers.push({
      id: 'draft_time_missing',
      code: 'draft_time_missing',
      message: 'A draft date and time is required before the room can open.',
    });
  }

  // One minimum everywhere: a league is 4 to MAX_LEAGUE_TEAMS teams, and a draft needs a league.
  if (league.members.length < MIN_LEAGUE_TEAMS) {
    blockers.push({
      id: 'insufficient_members',
      code: 'insufficient_members',
      message: `At least ${MIN_LEAGUE_TEAMS} teams are required to run a draft.`,
    });
  }

  if (!draft) {
    blockers.push({
      id: 'draft_room_missing',
      code: 'draft_room_missing',
      message: 'The draft room has not been created yet.',
    });
  } else if (draft.orders.length !== drafterCount) {
    // BR-09: the order holds the drafting members; a Bloodsucker is never in it.
    blockers.push({
      id: 'draft_order_missing',
      code: 'draft_order_missing',
      message: 'The draft order does not match the current league members.',
    });
  }

  if (capacity.rosterSpotsPerTeam <= 0 || capacity.requestedTotalPicks <= 0) {
    blockers.push({
      id: 'settings_missing',
      code: 'settings_missing',
      message: 'Roster and bench sizes must be configured before the draft can run.',
    });
  }

  if (capacity.activePlayerCount === 0) {
    blockers.push({
      id: 'player_pool_empty',
      code: 'player_pool_empty',
      message: 'No active players are available for this draft.',
    });
  }

  if (capacity.cappedByPlayerPool && capacity.activePlayerCount > 0) {
    blockers.push({
      id: 'player_pool_shortage',
      code: 'player_pool_shortage',
      message: `Only ${capacity.activePlayerCount} active players are available for ${capacity.requestedTotalPicks} requested draft picks.`,
    });
  }

  if (capacity.reservedPoolShortage > 0) {
    blockers.push({
      id: 'bloodsucker_pool_shortage',
      code: 'bloodsucker_pool_shortage',
      message: `The player pool is ${capacity.reservedPoolShortage} players short of filling the Bloodsucker's roster after the draft.`,
    });
  }

  for (const shortage of capacity.positionShortages) {
    blockers.push({
      id: `position_pool_shortage:${shortage.position}`,
      code: 'position_pool_shortage',
      message: `${shortage.position} roster settings require ${shortage.required} players, but only ${shortage.available} active ${shortage.position} players are available.`,
    });
  }

  // BR-02 and BR-06: a Bloodsucker league needs its Bloodsucker set and at least 8 teams.
  for (const formatBlocker of getLeagueFormatDraftBlockers({
    leagueFormat: league.settings.leagueFormat,
    bloodsuckerMemberId: league.settings.bloodsuckerMemberId,
    activeMemberIds: league.members.filter(isActivePrismaMembership).map((member) => member.id),
  })) {
    blockers.push({ id: formatBlocker.code, ...formatBlocker });
  }

  if (draft?.status === DraftStatus.COMPLETED) {
    blockers.push({
      id: 'draft_completed',
      code: 'draft_completed',
      message: 'This draft has already completed.',
    });
  }

  return blockers;
}

// Lobby states in which the draft room is open.
const OPEN_LOBBY_STATUSES = new Set(['OPEN', 'COUNTDOWN', 'LIVE']);

function resolveStatus(input: {
  draft: LeagueWithReadinessData['drafts'][number] | null;
  blockers: DraftReadinessBlocker[];
  shouldBeOpen: boolean;
}): DraftOperationalReadiness['status'] {
  const { draft, blockers, shouldBeOpen } = input;

  if (!draft) {
    return blockers.some((blocker) => blocker.code !== 'draft_room_missing')
      ? 'blocked'
      : 'not_configured';
  }

  if (draft.status === DraftStatus.COMPLETED) return 'completed';
  if (draft.status === DraftStatus.LIVE || draft.status === DraftStatus.PAUSED) return 'live';
  if (blockers.length > 0) return 'blocked';
  if (shouldBeOpen || OPEN_LOBBY_STATUSES.has(draft.lobbyStatus ?? '')) return 'room_open';

  return 'scheduled';
}

function buildLifecycle(input: {
  draft: LeagueWithReadinessData['drafts'][number] | null;
  blockers: DraftReadinessBlocker[];
  shouldBeOpen: boolean;
}): DraftOperationalReadiness['lifecycle'] {
  const { draft, blockers, shouldBeOpen } = input;
  const isRunning = draft?.status === DraftStatus.LIVE || draft?.status === DraftStatus.PAUSED;
  const isComplete = draft?.status === DraftStatus.COMPLETED;
  const roomIsOpen = Boolean(
    draft && (isRunning || shouldBeOpen || OPEN_LOBBY_STATUSES.has(draft.lobbyStatus ?? ''))
  );
  const hasHardStartBlocker = blockers.some((blocker) =>
    [
      'settings_missing',
      'draft_time_missing',
      'insufficient_members',
      'draft_order_missing',
      'player_pool_empty',
      'player_pool_shortage',
      'position_pool_shortage',
      'bloodsucker_missing',
      'bloodsucker_insufficient_teams',
      'bloodsucker_pool_shortage',
      'draft_completed',
    ].includes(blocker.code)
  );
  // Setup blockers gate entry only before the draft runs; a running draft stays enterable.
  const canEnterRoom = Boolean(
    draft && !isComplete && (isRunning || (roomIsOpen && !hasHardStartBlocker))
  );

  return {
    shouldBeOpen,
    canEnterRoom,
    canStartClock: Boolean(
      draft && shouldBeOpen && draft.status === DraftStatus.SCHEDULED && !hasHardStartBlocker
    ),
    isRunning,
    isComplete,
  };
}

export async function getLeagueDraftOperationalReadiness(
  client: ReadinessClient = defaultPrisma,
  input: DraftReadinessInput
): Promise<DraftOperationalReadiness> {
  const now = input.now ?? new Date();
  const [league, availablePlayers, activePlayersByPosition] = await Promise.all([
    client.league.findUnique({
      where: { id: input.leagueId },
      include: {
        settings: true,
        members: {
          where: { isActive: true },
          orderBy: [{ draftSlot: 'asc' }, { joinedAt: 'asc' }],
        },
        drafts: { ...ACTIVE_SEASON_DRAFT, include: { orders: true } },
      },
    }),
    client.player.count({ where: { active: true } }),
    countActiveDraftPlayersByPosition(client),
  ]);

  if (!league) {
    return buildMissingLeagueReadiness(input.leagueId);
  }

  const draft = activeSeasonDraftOf(league);
  const positionLimits = normalizeDraftPositionLimits(league.settings?.positionLimitsJson);
  const { drafters, bloodsucker } = splitDraftingMembers(
    league.members.filter(isActivePrismaMembership),
    league.settings
  );
  const capacity = calculateDraftCapacity({
    teamCount: drafters.length,
    reservedTeamCount: bloodsucker ? 1 : 0,
    positionLimits,
    activePlayerCount: availablePlayers,
    activePlayersByPosition,
    existingPickCount: 0,
    currentPick: draft?.currentPick,
  });
  const rosterSpots = capacity.rosterSpotsPerTeam;
  const totalPicks = capacity.totalPicks;
  const startAt = league.settings?.startAt ?? null;
  const shouldBeOpen = Boolean(startAt && startAt.getTime() <= now.getTime());
  const blockers = buildBlockers({ league, capacity, drafterCount: drafters.length });
  const lifecycle = buildLifecycle({ draft, blockers, shouldBeOpen });

  return {
    leagueId: league.id,
    draftId: draft?.id ?? null,
    status: resolveStatus({ draft, blockers, shouldBeOpen }),
    scheduledStartAt: startAt?.toISOString() ?? null,
    roomOpenedAt: draft?.lobbyOpenAt?.toISOString() ?? null,
    memberCount: league.members.length,
    rosterSpots,
    totalPicks,
    playerPool: {
      availableCount: availablePlayers,
      hasPlayers: availablePlayers > 0,
    },
    lifecycle,
    blockers,
  };
}
