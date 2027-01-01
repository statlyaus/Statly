import type { Prisma } from '@prisma/client';

import { normalizeDraftPositionLimits } from '@/lib/draftSettings';
import { isKeeperDeadlinePassed, validateKeeperSelections } from '@/lib/keeperRules';
import { normalizeCategoryDirections } from '@/lib/leagues/categoryDirections';
import type { KeeperImportPlayerPoolItem } from '@/lib/leagues/keeperImport';
import { prisma } from '@/lib/prisma';
import { ACTIVE_SEASON_DRAFT, activeSeasonDraftOf } from '@/server/draft/activeSeasonDraft';
import { isActivePrismaMembership, leagueManagerUserIds } from '@/server/leagues/activeMembership';
import { DRAFT_STARTED_SELECT, hasDraftStarted } from '@/server/leagues/draftStarted';
import { splitDraftingMembers } from '@/server/leagues/leagueFormat';
import { INTERACTIVE_LEAGUE_LOCK, lockLeagueRowOrBusy } from '@/server/leagues/leagueRowLock';
import { resolveCurrentStatsSeason } from '@/server/players/currentStatsSeason';
import { getCategoryRankings } from '@/server/rankings/getCategoryRankings';
import {
  normalizeFantasyCategoryKeys,
  REAL_DATA_NINE_CATEGORY_PRESET,
  type FantasyCategoryKey,
} from '@/types/fantasyCategories';
import type { CategoryDirection } from '@/types/leagues';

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

export interface UnclaimedSlotKeeperState {
  migrationSlotId: string;
  teamName: string;
  eligibleCount: number;
  /** Populated for commissioners staging prior-season rosters before a coach claims the team. */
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
  unclaimedSlots?: UnclaimedSlotKeeperState[];
  unclaimedSlotNames?: string[];
  leagueCategories?: FantasyCategoryKey[];
  playerPool?: KeeperImportPlayerPoolItem[];
}

async function loadKeeperContext(tx: Prisma.TransactionClient, leagueId: string) {
  const league = await tx.league.findUnique({
    where: { id: leagueId },
    select: {
      id: true,
      ownerId: true,
      activeSeasonId: true,
      categoriesJson: true,
      settings: {
        select: {
          keeperCount: true,
          keeperLockAt: true,
          timeZone: true,
          positionLimitsJson: true,
          leagueFormat: true,
          bloodsuckerMemberId: true,
          categoryDirectionsJson: true,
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
      migrationSlots: {
        where: { status: 'UNCLAIMED' },
        orderBy: [{ prevFinishRank: 'asc' }, { createdAt: 'asc' }],
        select: { id: true, teamName: true },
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

async function loadCommissionerPlayerPool(
  tx: Prisma.TransactionClient,
  leagueCategories: FantasyCategoryKey[],
  rawDirections: unknown
): Promise<KeeperImportPlayerPoolItem[]> {
  const allPlayers = await tx.player.findMany({
    orderBy: [{ name: 'asc' }],
    select: {
      id: true,
      name: true,
      club: true,
      position: true,
      active: true,
    },
  });

  const zScoresByPlayerId = new Map<string, Partial<Record<FantasyCategoryKey, number>>>();
  try {
    const categoryDirections = normalizeCategoryDirections(
      leagueCategories,
      rawDirections as Partial<Record<FantasyCategoryKey, CategoryDirection>> | null | undefined
    );
    const season = await resolveCurrentStatsSeason();
    const rankings = await getCategoryRankings({
      season,
      limit: 0,
      categories: leagueCategories,
      categoryDirections,
    });
    for (const ranked of rankings.players) {
      const zMap: Partial<Record<FantasyCategoryKey, number>> = {};
      let hasAny = false;
      for (const cat of leagueCategories) {
        const z = ranked.categories[cat]?.zScore;
        if (typeof z === 'number' && Number.isFinite(z)) {
          zMap[cat] = Number(z.toFixed(2));
          hasAny = true;
        }
      }
      if (hasAny) {
        zScoresByPlayerId.set(ranked.playerId, zMap);
      }
    }
  } catch {
    // Best-effort 9-cat fit overlay: player matching still works if rankings have no match rows.
  }

  return allPlayers.map((player) => {
    const categoryZScores = player.active ? zScoresByPlayerId.get(player.id) : undefined;
    return {
      id: player.id,
      name: player.name,
      club: player.club,
      position: player.position,
      active: player.active,
      ...(categoryZScores ? { categoryZScores } : {}),
    };
  });
}

async function buildLeagueKeepersReadModel(
  tx: Prisma.TransactionClient,
  leagueId: string,
  userId: string,
  now: Date,
  options: { includePool?: boolean } = {}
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
  const unclaimedSlotsList = ctx.league.migrationSlots ?? [];
  const unclaimedSlotIds = unclaimedSlotsList.map((slot) => slot.id);
  const unclaimedSlotNames = unclaimedSlotsList.map((slot) => slot.teamName);
  const leagueCategories = normalizeFantasyCategoryKeys(
    Array.isArray(ctx.league.categoriesJson) ? (ctx.league.categoriesJson as string[]) : [],
    [...REAL_DATA_NINE_CATEGORY_PRESET]
  );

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
      unclaimedSlots: [],
      unclaimedSlotNames,
      leagueCategories,
    };
  }

  const drafterIds = ctx.drafters.map((member) => member.id);
  const priorRosterTargets = [
    ...(drafterIds.length > 0 ? [{ memberId: { in: drafterIds } }] : []),
    ...(unclaimedSlotIds.length > 0 ? [{ migrationSlotId: { in: unclaimedSlotIds } }] : []),
  ];
  const [priorRosterRows, keeperRows] = await Promise.all([
    priorRosterTargets.length === 0
      ? []
      : tx.leaguePriorRosterPlayer.findMany({
          where: {
            leagueId,
            seasonId,
            OR: priorRosterTargets,
            player: { active: true },
          },
          orderBy: [{ player: { name: 'asc' } }],
          select: {
            memberId: true,
            migrationSlotId: true,
            player: { select: { id: true, name: true, position: true, club: true } },
          },
        }),
    drafterIds.length === 0
      ? []
      : tx.leagueKeeper.findMany({
          where: {
            leagueId,
            seasonId,
            memberId: { in: drafterIds },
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
  const eligibleBySlot = new Map<string, KeeperPlayerSummary[]>();
  for (const row of priorRosterRows) {
    const summary: KeeperPlayerSummary = {
      playerId: row.player.id,
      name: row.player.name,
      position: row.player.position,
      club: row.player.club,
    };
    if (row.memberId) {
      const list = eligibleByMember.get(row.memberId) ?? [];
      list.push(summary);
      eligibleByMember.set(row.memberId, list);
    } else if (row.migrationSlotId) {
      const list = eligibleBySlot.get(row.migrationSlotId) ?? [];
      list.push(summary);
      eligibleBySlot.set(row.migrationSlotId, list);
    }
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

  const unclaimedSlots: UnclaimedSlotKeeperState[] = unclaimedSlotsList.map((slot) => {
    const eligible = eligibleBySlot.get(slot.id) ?? [];
    return {
      migrationSlotId: slot.id,
      teamName: slot.teamName,
      eligibleCount: eligible.length,
      ...(canManage ? { eligiblePlayers: eligible } : {}),
    };
  });

  const shouldIncludePool = Boolean(
    options.includePool && canManage && !ctx.draftStarted && keeperCount > 0
  );
  const playerPool = shouldIncludePool
    ? await loadCommissionerPlayerPool(tx, leagueCategories, ctx.settings.categoryDirectionsJson)
    : undefined;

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
    unclaimedSlots,
    unclaimedSlotNames,
    leagueCategories,
    ...(playerPool ? { playerPool } : {}),
  };
}

export async function getLeagueKeepers(input: {
  leagueId: string;
  userId: string;
  includePool?: boolean;
  now?: Date;
}): Promise<LeagueKeepersReadModel> {
  return buildLeagueKeepersReadModel(
    prisma,
    input.leagueId,
    input.userId,
    input.now ?? new Date(),
    {
      includePool: input.includePool,
    }
  );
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

const MAX_PRIOR_ROSTER_PLAYERS_PER_TEAM = 40;

export interface ImportPriorRosterTeamInput {
  memberId?: string;
  migrationSlotId?: string;
  playerIds: readonly string[];
}

type NormalizedPriorRosterTarget =
  | { kind: 'member'; memberId: string; teamName: string; playerIds: string[] }
  | { kind: 'slot'; migrationSlotId: string; teamName: string; playerIds: string[] };

/**
 * `POST /api/leagues/[id]/keepers`: commissioner pre-draft import of prior-season rosters (and
 * optionally each joined team's selected keepers) for migrated / Year-1 keeper leagues. Supports
 * both joined drafting members and unclaimed Ghost Teams (`LeagueMigrationSlot`).
 */
export async function importPriorRosters(input: {
  leagueId: string;
  userId: string;
  rosters: readonly ImportPriorRosterTeamInput[];
  applyAsKeepers?: boolean;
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
    if (!canManage) {
      throw new KeeperCommandError(
        'FORBIDDEN',
        'Only the commissioner can import prior-season rosters.',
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
        "The draft has started, so prior-season rosters can't be imported.",
        409
      );
    }

    const keeperCount = ctx.settings.keeperCount ?? 0;
    if (keeperCount <= 0) {
      throw new KeeperCommandError(
        'KEEPERS_DISABLED',
        'Turn on keepers in league settings before importing prior-season rosters.',
        400
      );
    }

    if (input.rosters.length === 0) {
      throw new KeeperCommandError(
        'INVALID_KEEPERS',
        'Provide at least one team roster to import.',
        400
      );
    }

    const drafterById = new Map(ctx.drafters.map((member) => [member.id, member]));
    const unclaimedSlotsList = ctx.league.migrationSlots ?? [];
    const unclaimedSlotById = new Map(unclaimedSlotsList.map((slot) => [slot.id, slot]));
    const normalizedRosters: NormalizedPriorRosterTarget[] = [];
    const seenMemberIds = new Set<string>();
    const seenSlotIds = new Set<string>();
    const submittedOwnerByPlayerId = new Map<string, string>();

    for (const entry of input.rosters) {
      const memberId = entry.memberId?.trim() || '';
      const migrationSlotId = entry.migrationSlotId?.trim() || '';
      if (Boolean(memberId) === Boolean(migrationSlotId)) {
        throw new KeeperCommandError(
          'INVALID_KEEPERS',
          'Each roster import entry must target either a joined team or an unclaimed team.',
          400
        );
      }

      let teamName: string;
      if (memberId) {
        if (seenMemberIds.has(memberId)) {
          throw new KeeperCommandError(
            'INVALID_KEEPERS',
            'Each drafting team can only appear once in a roster import.',
            400
          );
        }
        if (ctx.bloodsucker?.id === memberId) {
          throw new KeeperCommandError(
            'BLOODSUCKER_NO_KEEPERS',
            'The Bloodsucker does not draft or retain keepers.',
            400
          );
        }
        const drafter = drafterById.get(memberId);
        if (!drafter) {
          throw new KeeperCommandError(
            'INVALID_KEEPERS',
            'One or more teams are not active drafters in this league.',
            400
          );
        }
        seenMemberIds.add(memberId);
        teamName = drafter.teamName;
      } else {
        if (seenSlotIds.has(migrationSlotId)) {
          throw new KeeperCommandError(
            'INVALID_KEEPERS',
            'Each unclaimed team can only appear once in a roster import.',
            400
          );
        }
        const slot = unclaimedSlotById.get(migrationSlotId);
        if (!slot) {
          throw new KeeperCommandError(
            'INVALID_KEEPERS',
            'One or more unclaimed teams are no longer available in this league.',
            400
          );
        }
        seenSlotIds.add(migrationSlotId);
        teamName = slot.teamName;
      }

      const uniquePlayerIds: string[] = [];
      const seenWithinTeam = new Set<string>();
      for (const rawId of entry.playerIds) {
        const playerId = String(rawId).trim();
        if (!playerId || seenWithinTeam.has(playerId)) continue;
        seenWithinTeam.add(playerId);
        const existingTeam = submittedOwnerByPlayerId.get(playerId);
        if (existingTeam) {
          throw new KeeperCommandError(
            'INVALID_KEEPERS',
            `A player cannot be assigned to both ${existingTeam} and ${teamName}.`,
            400
          );
        }
        submittedOwnerByPlayerId.set(playerId, teamName);
        uniquePlayerIds.push(playerId);
      }

      if (uniquePlayerIds.length > MAX_PRIOR_ROSTER_PLAYERS_PER_TEAM) {
        throw new KeeperCommandError(
          'INVALID_KEEPERS',
          `${teamName} exceeds the ${MAX_PRIOR_ROSTER_PLAYERS_PER_TEAM}-player prior-roster limit.`,
          400
        );
      }

      normalizedRosters.push(
        memberId
          ? { kind: 'member', memberId, teamName, playerIds: uniquePlayerIds }
          : { kind: 'slot', migrationSlotId, teamName, playerIds: uniquePlayerIds }
      );
    }

    const drafterIds = ctx.drafters.map((member) => member.id);
    const unclaimedSlotIds = unclaimedSlotsList.map((slot) => slot.id);
    const memberRosters = normalizedRosters.filter(
      (roster): roster is Extract<NormalizedPriorRosterTarget, { kind: 'member' }> =>
        roster.kind === 'member'
    );
    const targetMemberIds = memberRosters.map((roster) => roster.memberId);
    const targetSlotIds = normalizedRosters
      .filter(
        (roster): roster is Extract<NormalizedPriorRosterTarget, { kind: 'slot' }> =>
          roster.kind === 'slot'
      )
      .map((roster) => roster.migrationSlotId);
    const untouchedDrafterIds = drafterIds.filter((id) => !targetMemberIds.includes(id));
    const untouchedSlotIds = unclaimedSlotIds.filter((id) => !targetSlotIds.includes(id));
    const allPlayerIds = Array.from(submittedOwnerByPlayerId.keys());

    // A player can be in one squad a season, so an import takes him from a departed team or the
    // Bloodsucker. The rest of a departed team's squad waits for the coach who joins in its place.
    await tx.leaguePriorRosterPlayer.deleteMany({
      where: {
        leagueId: input.leagueId,
        seasonId,
        memberId: { notIn: drafterIds },
        playerId: { in: allPlayerIds },
      },
    });
    await tx.leagueKeeper.deleteMany({
      where: {
        leagueId: input.leagueId,
        seasonId,
        memberId: { notIn: drafterIds },
        playerId: { in: allPlayerIds },
      },
    });

    if (allPlayerIds.length > 0) {
      const playerRows = await tx.player.findMany({
        where: { id: { in: allPlayerIds } },
        select: { id: true, name: true, position: true, active: true },
      });
      const playerById = new Map(playerRows.map((row) => [row.id, row]));

      for (const playerId of allPlayerIds) {
        const player = playerById.get(playerId);
        if (!player) {
          throw new KeeperCommandError(
            'INVALID_KEEPERS',
            'One or more imported players could not be found.',
            400
          );
        }
        if (!player.active) {
          throw new KeeperCommandError(
            'INVALID_KEEPERS',
            `${player.name} is retired or delisted and cannot be imported as a keeper.`,
            400
          );
        }
      }

      const conflictClauses = [
        ...(untouchedDrafterIds.length > 0 ? [{ memberId: { in: untouchedDrafterIds } }] : []),
        ...(untouchedSlotIds.length > 0 ? [{ migrationSlotId: { in: untouchedSlotIds } }] : []),
      ];
      const conflictingPriorRows =
        conflictClauses.length === 0
          ? []
          : await tx.leaguePriorRosterPlayer.findMany({
              where: {
                leagueId: input.leagueId,
                seasonId,
                playerId: { in: allPlayerIds },
                OR: conflictClauses,
              },
              select: {
                playerId: true,
                member: { select: { teamName: true } },
                migrationSlot: { select: { teamName: true } },
              },
            });
      if (conflictingPriorRows.length > 0) {
        const conflict = conflictingPriorRows[0]!;
        const playerName = playerById.get(conflict.playerId)?.name ?? 'A player';
        const conflictTeamName =
          conflict.member?.teamName ?? conflict.migrationSlot?.teamName ?? 'another team';
        throw new KeeperCommandError(
          'INVALID_KEEPERS',
          `${playerName} is already on ${conflictTeamName}’s prior-season roster.`,
          400
        );
      }

      if (input.applyAsKeepers && memberRosters.length > 0) {
        const positionLimits = normalizeDraftPositionLimits(ctx.settings.positionLimitsJson);
        const playerPositionsById = new Map<string, string | null>(
          playerRows.map((row) => [row.id, row.position])
        );
        for (const roster of memberRosters) {
          const validation = validateKeeperSelections({
            playerIds: roster.playerIds,
            eligiblePlayerIds: new Set(roster.playerIds),
            keeperCount,
            positionLimits,
            playerPositionsById,
          });
          if (!validation.ok) {
            throw new KeeperCommandError(
              'INVALID_KEEPERS',
              `${roster.teamName}: ${validation.error}`,
              400
            );
          }
        }
      }
    }

    const existingSourceRow = await tx.leaguePriorRosterPlayer.findMany({
      where: { leagueId: input.leagueId, seasonId },
      take: 1,
      select: { sourceSeasonId: true },
    });
    const sourceSeasonId = existingSourceRow[0]?.sourceSeasonId ?? seasonId;

    if (targetMemberIds.length > 0) {
      await tx.leaguePriorRosterPlayer.deleteMany({
        where: { leagueId: input.leagueId, seasonId, memberId: { in: targetMemberIds } },
      });
    }
    if (targetSlotIds.length > 0) {
      await tx.leaguePriorRosterPlayer.deleteMany({
        where: { leagueId: input.leagueId, seasonId, migrationSlotId: { in: targetSlotIds } },
      });
    }

    const priorData = normalizedRosters.flatMap((roster) =>
      roster.playerIds.map((playerId) =>
        roster.kind === 'member'
          ? {
              leagueId: input.leagueId,
              seasonId,
              sourceSeasonId,
              memberId: roster.memberId,
              playerId,
            }
          : {
              leagueId: input.leagueId,
              seasonId,
              sourceSeasonId,
              migrationSlotId: roster.migrationSlotId,
              playerId,
            }
      )
    );
    if (priorData.length > 0) {
      await tx.leaguePriorRosterPlayer.createMany({ data: priorData });
    }

    if (targetMemberIds.length > 0) {
      if (input.applyAsKeepers) {
        await tx.leagueKeeper.deleteMany({
          where: { leagueId: input.leagueId, seasonId, memberId: { in: targetMemberIds } },
        });
        const keeperData = memberRosters.flatMap((roster) =>
          roster.playerIds.map((playerId) => ({
            leagueId: input.leagueId,
            seasonId,
            memberId: roster.memberId,
            playerId,
          }))
        );
        if (keeperData.length > 0) {
          await tx.leagueKeeper.createMany({ data: keeperData });
        }
      } else {
        for (const roster of memberRosters) {
          await tx.leagueKeeper.deleteMany({
            where: {
              leagueId: input.leagueId,
              seasonId,
              memberId: roster.memberId,
              ...(roster.playerIds.length > 0 ? { playerId: { notIn: roster.playerIds } } : {}),
            },
          });
        }
      }
    }

    await tx.leagueCompetitionAudit.create({
      data: {
        leagueId: input.leagueId,
        actorMemberId: viewerMember?.id ?? null,
        eventType: 'LEAGUE_FORMAT_CHANGED',
        payloadJson: {
          reason: 'PRIOR_ROSTERS_IMPORTED',
          seasonId,
          applyAsKeepers: Boolean(input.applyAsKeepers),
          teams: normalizedRosters.map((roster) =>
            roster.kind === 'member'
              ? { memberId: roster.memberId, playerCount: roster.playerIds.length }
              : { migrationSlotId: roster.migrationSlotId, playerCount: roster.playerIds.length }
          ),
        },
      },
    });

    return buildLeagueKeepersReadModel(tx, input.leagueId, input.userId, now);
  }, INTERACTIVE_LEAGUE_LOCK.transaction);
}
