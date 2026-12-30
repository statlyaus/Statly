import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

import { withJsonError } from '@/lib/apiResponse';
import { getAuthenticatedUserId } from '@/lib/serverAuth';
import { getLeagueMembershipAccess } from '@/server/leagues/membership';
import {
  loadLeagueStandingsHistory,
  withLiveScores,
} from '@/server/leagues/standingsHistoryLoader';

type RouteContext = { params: Promise<{ id: string }> };

async function loadStandings(request: NextRequest, { params }: RouteContext) {
  const userId = await getAuthenticatedUserId(request);
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id } = await params;
  const access = await getLeagueMembershipAccess(id, userId);
  if (!access.isMember) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const history = await loadLeagueStandingsHistory(id);
  if (!history) return NextResponse.json({ error: 'League not found' }, { status: 404 });

  return NextResponse.json(
    {
      success: true,
      data: {
        ...(await withLiveScores(history, { leagueId: id, userId })),
        viewerMemberId: access.memberId,
      },
    },
    { headers: { 'Cache-Control': 'private, no-store' } }
  );
}

/** League ladder with round-by-round results, rank history and form, for league members. */
export async function GET(request: NextRequest, context: RouteContext) {
  return withJsonError('Standings did not load. Try again in a few minutes.', () =>
    loadStandings(request, context)
  );
}
