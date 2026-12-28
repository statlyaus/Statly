import { prisma } from './prisma';
import { isActivePrismaMembership } from '@/server/leagues/activeMembership';
import { generateDeterministicMemberId } from './memberId';

export interface LeagueMembershipListItem {
  id: string;
  leagueId: string;
  userId: string;
  role: string;
  teamName: string;
  teamLogoUrl?: string;
  teamLogoPositionX?: number;
  teamLogoPositionY?: number;
  teamLogoZoom?: number;
  joinedAt?: unknown;
  leftAt?: unknown;
  isActive: boolean;
  source: 'prisma';
}

export function getLeagueMemberDocId(leagueId: string, userId: string): string {
  return generateDeterministicMemberId(leagueId, userId);
}

const PRISMA_MEMBERSHIP_LIST_SELECT = {
  id: true,
  userId: true,
  role: true,
  teamName: true,
  teamLogoUrl: true,
  teamLogoPositionX: true,
  teamLogoPositionY: true,
  teamLogoZoom: true,
  joinedAt: true,
  leftAt: true,
  isActive: true,
  status: true,
  isCoCommissioner: true,
} as const;

interface PrismaMembershipListRow {
  id: string;
  userId: string;
  teamName: string;
  teamLogoUrl: string | null;
  teamLogoPositionX: number | null;
  teamLogoPositionY: number | null;
  teamLogoZoom: number | null;
  joinedAt: Date;
  leftAt: Date | null;
  isCoCommissioner: boolean;
}

function toPrismaMembershipListItem(
  leagueId: string,
  ownerId: string,
  member: PrismaMembershipListRow
): LeagueMembershipListItem {
  return {
    id: member.id,
    leagueId,
    userId: member.userId,
    // The API's role vocabulary: the owner, a co-commissioner ('admin'), or an ordinary member.
    role: member.userId === ownerId ? 'owner' : member.isCoCommissioner ? 'admin' : 'member',
    teamName: member.teamName,
    ...(member.teamLogoUrl ? { teamLogoUrl: member.teamLogoUrl } : {}),
    ...(member.teamLogoPositionX != null ? { teamLogoPositionX: member.teamLogoPositionX } : {}),
    ...(member.teamLogoPositionY != null ? { teamLogoPositionY: member.teamLogoPositionY } : {}),
    ...(member.teamLogoZoom != null ? { teamLogoZoom: member.teamLogoZoom } : {}),
    joinedAt: member.joinedAt,
    ...(member.leftAt ? { leftAt: member.leftAt } : {}),
    isActive: true,
    source: 'prisma',
  };
}

/**
 * Active members of a league, read from Prisma (removed and declined rows excluded). Prisma owns
 * membership, so a league with no Prisma row has no members.
 */
export async function listActiveLeagueMembers(
  leagueId: string
): Promise<LeagueMembershipListItem[]> {
  const prismaLeague = await prisma.league.findUnique({
    where: { id: leagueId },
    select: {
      ownerId: true,
      members: {
        orderBy: [{ draftSlot: 'asc' }, { joinedAt: 'asc' }],
        select: PRISMA_MEMBERSHIP_LIST_SELECT,
      },
    },
  });

  if (!prismaLeague) {
    return [];
  }

  return prismaLeague.members
    .filter(isActivePrismaMembership)
    .map((member) => toPrismaMembershipListItem(leagueId, prismaLeague.ownerId, member));
}

/**
 * A user's active league memberships, read from Prisma and ordered by join time.
 */
export async function listActiveUserLeagueMemberships(
  userId: string
): Promise<LeagueMembershipListItem[]> {
  const memberships = await prisma.leagueMember.findMany({
    where: { userId },
    orderBy: { joinedAt: 'asc' },
    select: {
      ...PRISMA_MEMBERSHIP_LIST_SELECT,
      leagueId: true,
      league: { select: { ownerId: true } },
    },
  });

  return memberships
    .filter(isActivePrismaMembership)
    .map((member) => toPrismaMembershipListItem(member.leagueId, member.league.ownerId, member));
}
