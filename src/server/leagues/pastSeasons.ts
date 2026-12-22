import { logger } from '@/lib/logger';
import { getLeagueMembership } from '@/lib/leagueMembership';
import { prisma } from '@/lib/prisma';
import {
  TEAM_SYMBOL_FRAMING_SELECT,
  teamLogoFramingFields,
  type TeamSymbolFraming,
} from '@/lib/teamSymbol';

import { parseSeasonResult, type SeasonResult } from './seasonResult';

/** Shown for a member row that no longer exists. */
const FALLBACK_TEAM_NAME = 'Former team';

export interface PastSeasonTeam {
  teamName: string;
  teamLogoUrl: string | null;
  teamLogoFraming?: TeamSymbolFraming;
}

export interface PastSeason {
  seasonId: string;
  label: string;
  /** Null when the season's final standings were not recorded or cannot be read. */
  result: Pick<SeasonResult, 'ladder' | 'finals' | 'champion'> | null;
}

export interface PastSeasons {
  /** Newest first. */
  seasons: PastSeason[];
  /** The team behind every member id in `seasons`, under its current name. */
  teams: Record<string, PastSeasonTeam>;
  viewerMemberId: string | null;
}

export class PastSeasonsForbiddenError extends Error {
  constructor() {
    super('Only league members can see past seasons.');
    this.name = 'PastSeasonsForbiddenError';
  }
}

function memberIdsIn({ ladder, finals, champion }: NonNullable<PastSeason['result']>): string[] {
  return [
    ...ladder.map((row) => row.memberId),
    ...finals.flatMap((final) => [final.homeMemberId, final.awayMemberId]),
    champion.memberId,
  ].filter((id): id is string => id !== null);
}

/**
 * A league's seasons before the active one, for an active league member. The order, the numbers and
 * the champion are the ones frozen at the rollover. Team names are read from the member rows, whether
 * or not the member is still in the league, so a renamed team shows its new name and a deleted account
 * shows none of its old ones.
 */
export async function loadPastSeasons(leagueId: string, userId: string): Promise<PastSeasons> {
  const membership = await getLeagueMembership(leagueId, userId);
  if (!membership.isMember) throw new PastSeasonsForbiddenError();

  const rows = await prisma.leagueSeason.findMany({
    where: { leagueId, activeForLeague: { is: null } },
    orderBy: [{ year: { sort: 'desc', nulls: 'last' } }, { createdAt: 'desc' }],
    select: { id: true, label: true, finalResultJson: true },
  });
  const seasons = rows.map(({ id, label, finalResultJson }): PastSeason => {
    const result = parseSeasonResult(finalResultJson);
    if (!result && finalResultJson !== null) {
      logger.warn('A past season has a final result that cannot be read', {
        leagueId,
        seasonId: id,
      });
    }
    return {
      seasonId: id,
      label,
      result: result && {
        ladder: result.ladder,
        finals: result.finals,
        champion: result.champion,
      },
    };
  });

  const memberIds = [
    ...new Set(seasons.flatMap(({ result }) => (result ? memberIdsIn(result) : []))),
  ];
  const members = await prisma.leagueMember.findMany({
    where: { leagueId, id: { in: memberIds } },
    select: { id: true, teamName: true, teamLogoUrl: true, ...TEAM_SYMBOL_FRAMING_SELECT },
  });
  const memberById = new Map(members.map((member) => [member.id, member]));
  const teams = Object.fromEntries(
    memberIds.map((id): [string, PastSeasonTeam] => {
      const member = memberById.get(id);
      return [
        id,
        member
          ? {
              teamName: member.teamName,
              teamLogoUrl: member.teamLogoUrl,
              ...teamLogoFramingFields(member),
            }
          : { teamName: FALLBACK_TEAM_NAME, teamLogoUrl: null },
      ];
    })
  );
  return { seasons, teams, viewerMemberId: membership.memberDocId ?? null };
}
