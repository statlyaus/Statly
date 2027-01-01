import 'server-only';

import {
  parseRoundSnapshot,
  type LeagueOverviewSnapshot,
} from '@/components/league/overview/overviewSnapshot';

import { loadLeagueMatchupReadModel } from './matchupReadModel';
import { getLeagueMembershipAccess } from './membership';

/**
 * The round the Overview tab opens with, from the same read model as the Matchups route. Null when
 * the user is not an active member or the league is missing.
 */
export async function loadAuthorizedLeagueOverview({
  leagueId,
  userId,
}: {
  leagueId: string;
  userId: string;
}): Promise<LeagueOverviewSnapshot | null> {
  const access = await getLeagueMembershipAccess(leagueId, userId);
  if (!access.isMember) return null;

  const matchups = await loadLeagueMatchupReadModel({
    leagueId,
    userId,
    canManage: access.canManage,
  });
  const round = matchups
    ? parseRoundSnapshot({ success: true, data: matchups }, access.memberId)
    : null;
  return round ? { round } : null;
}
