import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

import { PRIVATE_NO_STORE_HEADERS, withJsonError } from '@/lib/apiResponse';
import { getAuthenticatedUserId } from '@/lib/serverAuth';
import { loadTeamInsights } from '@/server/leagues/teamInsights';

/** A team's recent results and category ranks, for the league's members. */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; memberId: string }> }
) {
  return withJsonError('This team’s form did not load.', async () => {
    const userId = await getAuthenticatedUserId(request);
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { id: leagueId, memberId } = await params;
    const result = await loadTeamInsights({ leagueId, memberId, userId });
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
    return NextResponse.json(
      { success: true, data: result.insights },
      { headers: PRIVATE_NO_STORE_HEADERS }
    );
  });
}
