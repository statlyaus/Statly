import 'server-only';

import { logger } from '@/lib/logger';
import { prisma } from '@/lib/prisma';

import { activeSeasonIdOf, currentFixtureMatchupWhere } from './activeSeason';
import { getLeagueMembershipAccess } from './membership';
import { resultFor, type ResultLetter } from './standingsHistory';
import { loadTeamCategoryProfile } from './teamCategoryProfile';

export interface TeamInsights {
  /** Last five finished matchups, oldest first. */
  form: ResultLetter[];
  strengths: {
    teamCount: number;
    /** Ranked on last season's squad averages, before the team's first finished round. */
    provisional: boolean;
    /** Best rank first. */
    categories: Array<{ key: string; label: string; rank: number }>;
  } | null;
}

const FORM_LENGTH = 5;

async function loadForm(leagueId: string, memberId: string): Promise<ResultLetter[]> {
  const league = await prisma.league.findUnique({
    where: { id: leagueId },
    select: {
      id: true,
      activeSeasonId: true,
      settings: { select: { competitionRulesVersion: true } },
    },
  });
  if (!league?.settings) return [];
  const matchups = await prisma.leagueMatchup.findMany({
    where: {
      AND: [
        currentFixtureMatchupWhere({
          leagueId,
          seasonId: activeSeasonIdOf(league),
          fixtureVersion: league.settings.competitionRulesVersion,
        }),
        {
          status: 'FINAL',
          OR: [
            { homeMemberId: memberId, awayMemberId: { not: null } },
            { awayMemberId: memberId, homeMemberId: { not: null } },
          ],
        },
      ],
    },
    orderBy: { round: 'desc' },
    take: FORM_LENGTH,
    select: {
      status: true,
      homeMemberId: true,
      awayMemberId: true,
      homeCategoryWins: true,
      awayCategoryWins: true,
      drawnCategories: true,
      winnerMemberId: true,
    },
  });
  return matchups.flatMap((matchup) => resultFor(matchup, memberId) ?? []).reverse();
}

/** What a team page adds to the lineup: recent results and where the team ranks in each category. */
export async function loadTeamInsights({
  leagueId,
  memberId,
  userId,
}: {
  leagueId: string;
  memberId: string;
  userId: string;
}): Promise<
  { ok: true; insights: TeamInsights } | { ok: false; status: 403 | 404; error: string }
> {
  const access = await getLeagueMembershipAccess(leagueId, userId);
  if (!access.isMember) return { ok: false, status: 403, error: 'Forbidden' };
  const member = await prisma.leagueMember.findFirst({
    where: { id: memberId, leagueId, isActive: true, status: 'ACTIVE' },
    select: { id: true },
  });
  if (!member) return { ok: false, status: 404, error: 'Team not found' };

  // Either can be missing without the other: the page simply leaves that part out.
  const unavailable = (part: string) => (error: unknown) => {
    logger.warn(`Team ${part} unavailable`, { leagueId, error });
    return null;
  };
  const [form, profile] = await Promise.all([
    loadForm(leagueId, memberId).catch(unavailable('form')),
    loadTeamCategoryProfile({ leagueId, viewerUserId: userId, memberId }).catch(
      unavailable('strengths')
    ),
  ]);
  return {
    ok: true,
    insights: {
      form: form ?? [],
      strengths:
        profile && profile.categories.length > 0
          ? {
              teamCount: profile.teamCount,
              provisional: profile.provisional ?? false,
              categories: profile.categories
                .map(({ key, label, rank }) => ({ key, label, rank }))
                .sort((a, b) => a.rank - b.rank),
            }
          : null,
    },
  };
}
