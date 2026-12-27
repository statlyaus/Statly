import 'server-only';

import {
  parseRoundSnapshot,
  type LeagueOverviewSnapshot,
} from '@/components/league/overview/overviewSnapshot';

import { loadLeagueMatchupReadModel } from './matchupReadModel';
import { getLeagueMembershipAccess } from './membership';
import { loadLeagueStandingsHistory } from './standingsHistoryLoader';

/**
 * The round and ladder the Overview tab opens with, from the same read models as the Matchups and
 * Standings routes. Null when the user is not an active member or the league is missing.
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

  const [matchups, history] = await Promise.all([
    loadLeagueMatchupReadModel({ leagueId, userId, canManage: access.canManage }),
    loadLeagueStandingsHistory(leagueId),
  ]);
  const round = matchups
    ? parseRoundSnapshot({ success: true, data: matchups }, access.memberId)
    : null;
  if (!round || !history) return null;

  return { round, standings: { ...history, viewerMemberId: access.memberId ?? null } };
}
