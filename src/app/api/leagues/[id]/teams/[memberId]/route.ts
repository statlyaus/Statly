import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

import { PRIVATE_NO_STORE_HEADERS } from '@/lib/apiResponse';
import { logger } from '@/lib/logger';
import { getAuthenticatedUserId } from '@/lib/serverAuth';
import { loadAuthorizedLeagueTeamRoster } from '@/server/leagues/teamRosterReadModel';

const REFUSALS = {
  unauthorized: { status: 401, error: 'Unauthorized' },
  forbidden: { status: 403, error: 'Forbidden' },
  'not-found': { status: 404, error: 'That team is not in this league any more.' },
} as const;

/** One team's roster, for the league's members. */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; memberId: string }> }
): Promise<NextResponse> {
  try {
    const { id: leagueId, memberId } = await params;
    const viewerUserId = await getAuthenticatedUserId(request);
    const result = await loadAuthorizedLeagueTeamRoster({ leagueId, memberId, viewerUserId });
    if (!result.ok) {
      const { status, error } = REFUSALS[result.status];
      return NextResponse.json(
        { success: false, error },
        { status, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }
    return NextResponse.json(
      { success: true, data: result.roster },
      { headers: PRIVATE_NO_STORE_HEADERS }
    );
  } catch (error) {
    logger.error('Failed to load a league team roster', {
      error: error instanceof Error ? error.message : String(error),
    });
    return NextResponse.json(
      { success: false, error: 'This team did not load. Try again in a few minutes.' },
      { status: 500, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }
}
