import 'server-only';

import type { LeaguePlayersApiPayload } from '@/components/league/players/LeaguePlayersResearchPanel';
import {
  buildResearchPreview,
  type LeaguePlayersPreview,
} from '@/components/league/players/researchPreview';
import type { MyTeamData } from '@/components/league/myteam/myTeamHelpers';

import { firstWaiverQuery } from '@/components/waivers/waiverFirstQuery';
import type { WaiverBootstrapResponse } from '@/components/waivers/useLeagueWaivers';
import { loadWaiverPage } from '@/server/waivers/waiverPage';

import { loadLeaguePlayerResearchSnapshot } from './leaguePlayerResearchReadModel';
import { loadLineupPage } from './lineupPage';
import { loadLeagueMatchupReadModel } from './matchupReadModel';
import { getLeagueMembershipAccess } from './membership';
import { loadLeagueStandingsHistory, withLiveScores } from './standingsHistoryLoader';

interface Viewer {
  leagueId: string;
  userId: string;
}

/**
 * What the Matchups, Standings, My Team and Waivers routes answer, for the league page to
 * send with its HTML, so a tab opened by address does not wait for its code before asking. Null when
 * the user is not an active member or the league is missing.
 */
export async function loadAuthorizedMatchups({
  leagueId,
  userId,
  ...choice
}: Viewer & { round?: number; matchupId?: string }) {
  const access = await getLeagueMembershipAccess(leagueId, userId);
  if (!access.isMember) return null;
  return loadLeagueMatchupReadModel({
    leagueId,
    userId,
    ...choice,
    canManage: access.canManage,
    includeProjection: true,
  });
}

export async function loadAuthorizedStandings({ leagueId, userId }: Viewer) {
  const access = await getLeagueMembershipAccess(leagueId, userId);
  if (!access.isMember) return null;
  const history = await loadLeagueStandingsHistory(leagueId);
  if (!history) return null;
  return {
    ...(await withLiveScores(history, { leagueId, userId })),
    viewerMemberId: access.memberId,
  };
}

export async function loadAuthorizedLineup(
  input: Parameters<typeof loadLineupPage>[0]
): Promise<MyTeamData | null> {
  const page = await loadLineupPage(input);
  // Dates become text, as in the route's answer.
  return page.ok ? (JSON.parse(JSON.stringify(page.data)) as MyTeamData) : null;
}

export async function loadAuthorizedWaivers({
  playerId,
  ...viewer
}: Viewer & { playerId?: string }): Promise<WaiverBootstrapResponse | null> {
  const page = await loadWaiverPage({ ...viewer, query: firstWaiverQuery(playerId) });
  return page ? (JSON.parse(JSON.stringify(page)) as WaiverBootstrapResponse) : null;
}

/** A phone's first screen of Players. Refuses with an error, as its loader does, a viewer outside the league. */
export async function loadAuthorizedPlayersPreview(
  viewer: Viewer
): Promise<LeaguePlayersPreview | null> {
  const snapshot = await loadLeaguePlayerResearchSnapshot(viewer);
  return snapshot
    ? buildResearchPreview(JSON.parse(JSON.stringify(snapshot)) as LeaguePlayersApiPayload)
    : null;
}
