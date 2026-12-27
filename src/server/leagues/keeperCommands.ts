import type { Prisma } from '@prisma/client';

import { normalizeDraftPositionLimits } from '@/lib/draftSettings';
import { isKeeperDeadlinePassed, validateKeeperSelections } from '@/lib/keeperRules';
import { prisma } from '@/lib/prisma';
import { ACTIVE_SEASON_DRAFT, activeSeasonDraftOf } from '@/server/draft/activeSeasonDraft';
import { isActivePrismaMembership, leagueManagerUserIds } from '@/server/leagues/activeMembership';
import { DRAFT_STARTED_SELECT, hasDraftStarted } from '@/server/leagues/draftStarted';
import { splitDraftingMembers } from '@/server/leagues/leagueFormat';
import { INTERACTIVE_LEAGUE_LOCK, lockLeagueRowOrBusy } from '@/server/leagues/leagueRowLock';

export type KeeperErrorCode =
  | 'NOT_FOUND'
  | 'FORBIDDEN'
  | 'NO_ACTIVE_SEASON'
  | 'DRAFT_STARTED'
  | 'KEEPERS_LOCKED'
  | 'KEEPERS_DISABLED'
  | 'BLOODSUCKER_NO_KEEPERS'
  | 'INVALID_KEEPERS';

export class KeeperCommandError extends Error {
  constructor(
    public readonly code: KeeperErrorCode,
    message: string,
    public readonly status: 400 | 403 | 404 | 409
  ) {
    super(message);
    this.name = 'KeeperCommandError';
  }
}

export interface KeeperPlayerSummary {
  playerId: string;
  name: string;
  position: string;
  club: string;
}

export interface TeamKeeperState {
  memberId: string;
  teamName: string;
  isViewer: boolean;
  eligibleCount: number;
  keptPlayers: Array<KeeperPlayerSummary & { lockedAt: string | null }>;
  /** Populated for the viewer's own team and for commissioners managing other teams. */
  eligiblePlayers?: KeeperPlayerSummary[];
}

export interface LeagueKeepersReadModel {
  leagueId: string;
  seasonId: string | null;
  keeperCount: number;
  keeperLockAt: string | null;
  timeZone: string;
  draftStarted: boolean;
  deadlinePassed: boolean;
  canManage: boolean;
  viewerMemberId: string | null;
  viewerIsBloodsucker: boolean;
  hasPriorSeasonRoster: boolean;
  teams: TeamKeeperState[];
}

async function loadKeeperContext(tx: Prisma.TransactionClient, leagueId: string) {
  const league = await tx.league.findUnique({
    where: { id: leagueId },
    select: {
      id: true,
      ownerId: true,
      activeSeasonId: true,
      settings: {
        select: {
          keeperCount: true,
          keeperLockAt: true,
          timeZone: true,
          positionLimitsJson: true,
          leagueFormat: true,
          bloodsuckerMemberId: true,
        },
      },
      members: {
        orderBy: [{ draftSlot: 'asc' }, { joinedAt: 'asc' }],
        select: {
          id: true,
          userId: true,
          teamName: true,
          draftSlot: true,
          isActive: true,
          status: true,
          isCoCommissioner: true,
        },
      },
      drafts: {
        ...ACTIVE_SEASON_DRAFT,
        select: {
          ...DRAFT_STARTED_SELECT,
          id: true,
        },
      },
    },
  });
  if (!league?.settings) return null;

  const activeMembers = league.members.filter(isActivePrismaMembership);
  const { drafters, bloodsucker } = splitDraftingMembers(activeMembers, league.settings);
  const draft = activeSeasonDraftOf(league);

  return {
    league,
    settings: league.settings,
    activeMembers,
    drafters,
    bloodsucker,
    draftStarted: draft ? hasDraftStarted(draft) : false,
  };
}

async function buildLeagueKeepersReadModel(
  tx: Prisma.TransactionClient,
  leagueId: string,
  userId: string,
  now: Date
): Promise<LeagueKeepersReadModel> {
  const ctx = await loadKeeperContext(tx, leagueId);
  if (!ctx) {
    throw new KeeperCommandError('NOT_FOUND', 'League not found.', 404);
  }

  const viewerMember = ctx.activeMembers.find((member) => member.userId === userId) ?? null;
  const canManage = leagueManagerUserIds(ctx.league).includes(userId);
  if (!viewerMember && !canManage) {
    throw new KeeperCommandError('FORBIDDEN', 'You are not an active member of this league.', 403);
  }

  const seasonId = ctx.league.activeSeasonId;
  const keeperCount = ctx.settings.keeperCount ?? 0;
  const deadlinePassed = isKeeperDeadlinePassed(ctx.settings.keeperLockAt, now);

  if (!seasonId) {
    return {
      leagueId,
      seasonId: null,
      keeperCount,
      keeperLockAt: ctx.settings.keeperLockAt?.toISOString() ?? null,
      timeZone: ctx.settings.timeZone,
      draftStarted: ctx.draftStarted,
      deadlinePassed,
      canManage,
      viewerMemberId: viewerMember?.id ?? null,
      viewerIsBloodsucker: Boolean(viewerMember && ctx.bloodsucker?.id === viewerMember.id),
      hasPriorSeasonRoster: false,
      teams: [],
    };
  }

  const [priorRosterRows, keeperRows] = await Promise.all([
    tx.leaguePriorRosterPlayer.findMany({
      where: {
        leagueId,
        seasonId,
        player: { active: true },
      },
      orderBy: [{ player: { name: 'asc' } }],
      select: {
        memberId: true,
        player: { select: { id: true, name: true, position: true, club: true } },
      },
    }),
    tx.leagueKeeper.findMany({
      where: {
        leagueId,
        seasonId,
        player: { active: true },
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: {
        memberId: true,
        lockedAt: true,
        player: { select: { id: true, name: true, position: true, club: true } },
      },
    }),
  ]);

  const eligibleByMember = new Map<string, KeeperPlayerSummary[]>();
  for (const row of priorRosterRows) {
    const list = eligibleByMember.get(row.memberId) ?? [];
    list.push({
      playerId: row.player.id,
      name: row.player.name,
      position: row.player.position,
      club: row.player.club,
    });
    eligibleByMember.set(row.memberId, list);
  }

  const keptByMember = new Map<string, Array<KeeperPlayerSummary & { lockedAt: string | null }>>();
  for (const row of keeperRows) {
    const list = keptByMember.get(row.memberId) ?? [];
    list.push({
      playerId: row.player.id,
      name: row.player.name,
      position: row.player.position,
      club: row.player.club,
      lockedAt: row.lockedAt?.toISOString() ?? null,
    });
    keptByMember.set(row.memberId, list);
  }

  const teams: TeamKeeperState[] = ctx.drafters.map((member) => {
    const isViewer = viewerMember?.id === member.id;
    const eligible = eligibleByMember.get(member.id) ?? [];
    return {
      memberId: member.id,
      teamName: member.teamName,
      isViewer,
      eligibleCount: eligible.length,
      keptPlayers: keptByMember.get(member.id) ?? [],
      ...(isViewer || canManage ? { eligiblePlayers: eligible } : {}),
    };
  });

  return {
    leagueId,
    seasonId,
    keeperCount,
    keeperLockAt: ctx.settings.keeperLockAt?.toISOString() ?? null,
    timeZone: ctx.settings.timeZone,
    draftStarted: ctx.draftStarted,
    deadlinePassed,
    canManage,
    viewerMemberId: viewerMember?.id ?? null,
    viewerIsBloodsucker: Boolean(viewerMember && ctx.bloodsucker?.id === viewerMember.id),
    hasPriorSeasonRoster: priorRosterRows.length > 0,
    teams,
  };
}

export async function getLeagueKeepers(input: {
  leagueId: string;
  userId: string;
  now?: Date;
}): Promise<LeagueKeepersReadModel> {
  return buildLeagueKeepersReadModel(prisma, input.leagueId, input.userId, input.now ?? new Date());
}

/**
 * `PUT /api/leagues/[id]/keepers`: replaces one drafting team's keeper selections for the league's
 * active season. Coaches may edit their own keepers before `keeperLockAt` and before the draft
 * starts; commissioners may edit any drafting team until the draft starts.
 */
export async function saveTeamKeepers(input: {
  leagueId: string;
  userId: string;
  targetMemberId?: string;
  playerIds: readonly string[];
  now?: Date;
}): Promise<LeagueKeepersReadModel> {
  const now = input.now ?? new Date();

  return prisma.$transaction(async (tx) => {
    await lockLeagueRowOrBusy(tx, input.leagueId, INTERACTIVE_LEAGUE_LOCK.waitMs);
    const ctx = await loadKeeperContext(tx, input.leagueId);
    if (!ctx) {
      throw new KeeperCommandError('NOT_FOUND', 'League not found.', 404);
    }

    const viewerMember = ctx.activeMembers.find((member) => member.userId === input.userId) ?? null;
    const canManage = leagueManagerUserIds(ctx.league).includes(input.userId);
    if (!viewerMember && !canManage) {
      throw new KeeperCommandError(
        'FORBIDDEN',
        'You are not an active member of this league.',
        403
      );
    }

    const seasonId = ctx.league.activeSeasonId;
    if (!seasonId) {
      throw new KeeperCommandError('NO_ACTIVE_SEASON', 'This league has no active season.', 409);
    }

    if (ctx.draftStarted) {
      throw new KeeperCommandError(
        'DRAFT_STARTED',
        "The draft has started, so keepers can't be changed.",
        409
      );
    }

    const keeperCount = ctx.settings.keeperCount ?? 0;
    if (keeperCount <= 0 && input.playerIds.length > 0) {
      throw new KeeperCommandError(
        'KEEPERS_DISABLED',
        'Keepers are disabled for this league.',
        400
      );
    }

    const targetMemberId = input.targetMemberId ?? viewerMember?.id;
    if (!targetMemberId) {
      throw new KeeperCommandError('INVALID_KEEPERS', 'Choose a team to update keepers for.', 400);
    }

    if (targetMemberId !== viewerMember?.id && !canManage) {
      throw new KeeperCommandError(
        'FORBIDDEN',
        'Only the commissioner can edit another team’s keepers.',
        403
      );
    }

    if (ctx.bloodsucker?.id === targetMemberId) {
      throw new KeeperCommandError(
        'BLOODSUCKER_NO_KEEPERS',
        'The Bloodsucker does not draft or retain keepers.',
        400
      );
    }

    if (!ctx.drafters.some((member) => member.id === targetMemberId)) {
      throw new KeeperCommandError(
        'INVALID_KEEPERS',
        'That team is not an active drafter in this league.',
        400
      );
    }

    if (!canManage && isKeeperDeadlinePassed(ctx.settings.keeperLockAt, now)) {
      throw new KeeperCommandError(
        'KEEPERS_LOCKED',
        'The keeper lock deadline has passed. Ask your commissioner to make changes.',
        409
      );
    }

    const eligibleRows = await tx.leaguePriorRosterPlayer.findMany({
      where: {
        leagueId: input.leagueId,
        seasonId,
        memberId: targetMemberId,
        player: { active: true },
      },
      select: {
        playerId: true,
        player: { select: { position: true } },
      },
    });

    const eligiblePlayerIds = new Set(eligibleRows.map((row) => row.playerId));
    const playerPositionsById = new Map<string, string | null>(
      eligibleRows.map((row) => [row.playerId, row.player.position])
    );

    const validation = validateKeeperSelections({
      playerIds: input.playerIds,
      eligiblePlayerIds,
      keeperCount,
      positionLimits: normalizeDraftPositionLimits(ctx.settings.positionLimitsJson),
      playerPositionsById,
    });

    if (!validation.ok) {
      throw new KeeperCommandError('INVALID_KEEPERS', validation.error, 400);
    }

    await tx.leagueKeeper.deleteMany({
      where: { leagueId: input.leagueId, seasonId, memberId: targetMemberId },
    });

    if (validation.playerIds.length > 0) {
      await tx.leagueKeeper.createMany({
        data: validation.playerIds.map((playerId) => ({
          leagueId: input.leagueId,
          seasonId,
          memberId: targetMemberId,
          playerId,
        })),
      });
    }

    await tx.leagueCompetitionAudit.create({
      data: {
        leagueId: input.leagueId,
        actorMemberId: viewerMember?.id ?? null,
        eventType: 'LEAGUE_FORMAT_CHANGED',
        payloadJson: {
          reason: 'KEEPERS_UPDATED',
          seasonId,
          memberId: targetMemberId,
          playerIds: validation.playerIds,
        },
      },
    });

    return buildLeagueKeepersReadModel(tx, input.leagueId, input.userId, now);
  }, INTERACTIVE_LEAGUE_LOCK.transaction);
}
