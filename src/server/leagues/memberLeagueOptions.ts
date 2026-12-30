import { prisma } from '@/lib/prisma';

import { isActivePrismaMembership } from './membership';

export interface MemberLeagueOption {
  id: string;
  name: string;
  /** The league's season is being played. */
  inSeason?: boolean;
}

/** Leagues the user currently has a team in, most recently joined first. */
export async function loadMemberLeagueOptions(userId: string): Promise<MemberLeagueOption[]> {
  const memberships = await prisma.leagueMember.findMany({
    where: { userId },
    orderBy: { joinedAt: 'desc' },
    select: {
      isActive: true,
      status: true,
      league: {
        select: { id: true, name: true, settings: { select: { competitionStatus: true } } },
      },
    },
  });

  return memberships.filter(isActivePrismaMembership).map(({ league }) => ({
    id: league.id,
    name: league.name,
    inSeason: league.settings?.competitionStatus === 'ACTIVE',
  }));
}
