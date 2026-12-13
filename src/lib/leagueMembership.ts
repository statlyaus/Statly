import { prisma } from './prisma';
import { isActivePrismaMembership } from '@/server/leagues/activeMembership';
import { generateDeterministicMemberId } from '../utils/firestore';

export type MembershipSource = 'prisma' | 'none';

export interface MembershipCheckResult {
  isMember: boolean;
  /** Always `prisma` for a member and `none` otherwise: Prisma is the only membership authority. */
  source: MembershipSource;
  /** The Prisma `LeagueMember` id, or the user id for an owner with no member row. */
  memberDocId?: string;
}

export interface LeagueMembershipReadResult extends MembershipCheckResult {
  data?: Record<string, unknown>;
}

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
  source: Exclude<MembershipSource, 'none'>;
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

/**
 * Reads a user's league membership data from Prisma. A league with no Prisma row, or a user with no
 * active Prisma membership who is not the league owner, is not a member. Firestore member documents
 * are a compatibility projection and never decide membership or role.
 */
export async function getLeagueMembership(
  leagueId: string,
  userId: string
): Promise<LeagueMembershipReadResult> {
  const prismaLeague = await prisma.league.findUnique({
    where: { id: leagueId },
    select: {
      ownerId: true,
      members: {
        where: { userId },
        select: {
          id: true,
          userId: true,
          role: true,
          teamName: true,
          teamLogoUrl: true,
          teamLogoPositionX: true,
          teamLogoPositionY: true,
          teamLogoZoom: true,
          joinedAt: true,
          isActive: true,
          status: true,
        },
        take: 1,
      },
    },
  });

  if (prismaLeague) {
    // A removed or declined member keeps its row for history but no longer belongs to the league.
    const member = prismaLeague.members.find(isActivePrismaMembership);
    if (!member && prismaLeague.ownerId !== userId) {
      return { isMember: false, source: 'none' };
    }

    const role = String(member?.role ?? 'OWNER');
    const teamName = member?.teamName ?? 'Team';
    const teamLogoUrl = member?.teamLogoUrl ?? undefined;
    const teamLogoPositionX = member?.teamLogoPositionX ?? undefined;
    const teamLogoPositionY = member?.teamLogoPositionY ?? undefined;
    const teamLogoZoom = member?.teamLogoZoom ?? undefined;
    const joinedAt = member?.joinedAt;

    return {
      isMember: true,
      source: 'prisma',
      memberDocId: member?.id ?? userId,
      data: {
        leagueId,
        userId: member?.userId ?? userId,
        role,
        teamName,
        teamLogoUrl,
        teamLogoPositionX,
        teamLogoPositionY,
        teamLogoZoom,
        ...(joinedAt ? { joinedAt } : {}),
        isActive: true,
        status: 'ACTIVE',
      },
    };
  }

  return { isMember: false, source: 'none' };
}

/**
 * Verify whether a given user is a member of the specified league.
 */
export async function verifyLeagueMembership(
  leagueId: string,
  userId: string
): Promise<MembershipCheckResult> {
  const result = await getLeagueMembership(leagueId, userId);
  return {
    isMember: result.isMember,
    source: result.source,
    ...(result.memberDocId ? { memberDocId: result.memberDocId } : {}),
  };
}
