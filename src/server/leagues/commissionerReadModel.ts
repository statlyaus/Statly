import type { Prisma, PrismaClient } from '@prisma/client';
import { LeagueRole } from '@prisma/client';

import { prisma as defaultPrisma } from '@/lib/prisma';
import { ACTIVE_SEASON_DRAFT, activeSeasonDraftOf } from '@/server/draft/activeSeasonDraft';
import type { LeagueJoinStatus } from '@/types/leagues';

import { isActivePrismaMembership } from './activeMembership';
import { leagueJoinStatus } from './joinStatus';
import { memberRemovalBlock } from './memberCommands';
import { loadSeasonRolloverState, seasonRolloverLeagueSelect } from './seasonRollover';

export interface CommissionerLeagueMember {
  userId: string;
  teamName: string;
  managerName: string | null;
  isOwner: boolean;
  isCoCommissioner: boolean;
  joinedAt: string;
}

/** The next season a finished league can start, now or from a date. */
export interface CommissionerNextSeason {
  /** Sent back with the command, so a stale page cannot start a second season. */
  fromSeasonId: string;
  year: number;
  /** When it can start, while last season's stats can still be corrected; null when it can now. */
  availableFrom: string | null;
}

export interface CommissionerLeague {
  id: string;
  name: string;
  inviteCode: string;
  maxTeams: number;
  /** Whether the invite code still lets anyone in. */
  joinStatus: LeagueJoinStatus;
  /** Mirrors the removeLeagueMember rule so the page can explain it; the command still enforces it. */
  memberRemovalOpen: boolean;
  /** Why removal is closed (the command's own message), or null while it is open. */
  memberRemovalClosedReason: string | null;
  /** Set once the season is complete; the startNextSeason command enforces the same rule. */
  nextSeason: CommissionerNextSeason | null;
  members: CommissionerLeagueMember[];
}

const commissionerLeagueSelect = {
  ...seasonRolloverLeagueSelect,
  name: true,
  inviteCode: true,
  settings: {
    select: {
      ...seasonRolloverLeagueSelect.settings.select,
      maxTeams: true,
      competitionPublishedAt: true,
    },
  },
  drafts: {
    ...ACTIVE_SEASON_DRAFT,
    select: {
      status: true,
      startedAt: true,
      lobbyStatus: true,
      _count: { select: { picks: true } },
    },
  },
  members: {
    orderBy: [{ draftSlot: 'asc' }, { joinedAt: 'asc' }],
    select: {
      userId: true,
      teamName: true,
      role: true,
      isActive: true,
      status: true,
      isCoCommissioner: true,
      joinedAt: true,
      user: { select: { displayName: true } },
    },
  },
} satisfies Prisma.LeagueSelect;

type CommissionerClient = {
  league: Pick<PrismaClient['league'], 'findMany'>;
  leagueCompetitionRound: Pick<PrismaClient['leagueCompetitionRound'], 'aggregate' | 'count'>;
};

async function loadNextSeason(
  client: CommissionerClient,
  league: Prisma.LeagueGetPayload<{ select: typeof commissionerLeagueSelect }>,
  now: Date
): Promise<CommissionerNextSeason | null> {
  if (league.settings.competitionStatus !== 'COMPLETE') return null;
  const { seasonId, nextYear, block } = await loadSeasonRolloverState(client, league, now);
  if (block && !block.availableFrom) return null;
  return {
    fromSeasonId: seasonId,
    year: nextYear,
    availableFrom: block?.availableFrom?.toISOString() ?? null,
  };
}

function memberRemovalState(
  draft: Parameters<typeof memberRemovalBlock>[0],
  competitionPublishedAt: Date | null
): Pick<CommissionerLeague, 'memberRemovalOpen' | 'memberRemovalClosedReason'> {
  const block = memberRemovalBlock(draft, competitionPublishedAt);
  return { memberRemovalOpen: block === null, memberRemovalClosedReason: block?.message ?? null };
}

/** Leagues the user owns, which are the leagues whose members they may remove or hand over. */
export async function loadCommissionerLeagues(
  userId: string,
  client: CommissionerClient = defaultPrisma,
  now = new Date()
): Promise<CommissionerLeague[]> {
  const leagues = await client.league.findMany({
    where: { ownerId: userId },
    orderBy: { createdAt: 'desc' },
    select: commissionerLeagueSelect,
  });

  const nextSeasons = await Promise.all(
    leagues.map((league) => loadNextSeason(client, league, now))
  );
  return leagues.map((league, index) => {
    const draft = activeSeasonDraftOf(league);
    const activeMembers = league.members.filter(isActivePrismaMembership);
    return {
      id: league.id,
      name: league.name,
      inviteCode: league.inviteCode,
      maxTeams: league.settings.maxTeams,
      joinStatus: leagueJoinStatus({
        draft,
        settings: league.settings,
        activeMemberCount: activeMembers.length,
      }),
      ...memberRemovalState(draft, league.settings.competitionPublishedAt),
      nextSeason: nextSeasons[index],
      members: activeMembers.map((member) => ({
        userId: member.userId,
        teamName: member.teamName,
        managerName: member.user?.displayName ?? null,
        isOwner: member.role === LeagueRole.OWNER || member.userId === userId,
        isCoCommissioner: member.isCoCommissioner,
        joinedAt: member.joinedAt.toISOString(),
      })),
    };
  });
}
