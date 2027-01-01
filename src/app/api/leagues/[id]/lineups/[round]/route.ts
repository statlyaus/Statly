import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

import { withJsonError } from '@/lib/apiResponse';
import { getAuthenticatedUserId } from '@/lib/serverAuth';
import { loadLineupPage, resolveRoundNumber } from '@/server/leagues/lineupPage';
import { saveMemberLineup } from '@/server/leagues/lineupService';
import { getLeagueMembershipAccess } from '@/server/leagues/membership';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; round: string }> }
) {
  return withJsonError('Could not load lineup', async () => {
    const userId = await getAuthenticatedUserId(request);
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { id, round } = await params;
    const page = await loadLineupPage({
      leagueId: id,
      userId,
      round,
      memberId: request.nextUrl.searchParams.get('memberId'),
    });
    if (!page.ok) return NextResponse.json({ error: page.error }, { status: page.status });
    return NextResponse.json(
      { success: true, data: page.data },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  });
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; round: string }> }
) {
  return withJsonError('Could not save lineup', async () => {
    const userId = await getAuthenticatedUserId(request);
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { id, round } = await params;
    const access = await getLeagueMembershipAccess(id, userId);
    if (!access.isMember) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const roundNumber = await resolveRoundNumber(id, round);
    if (roundNumber === null) return NextResponse.json({ error: 'Invalid round' }, { status: 400 });

    const body = (await request.json().catch(() => null)) as {
      players?: unknown;
      base?: unknown;
    } | null;
    if (!body || !Array.isArray(body.players)) {
      // An omitted list must never be read as "clear my lineup".
      return NextResponse.json(
        { error: 'Invalid lineup', details: ['Lineup payload must include a players list.'] },
        { status: 400 }
      );
    }
    const result = await saveMemberLineup({
      leagueId: id,
      memberId: access.memberId,
      round: roundNumber,
      players: body.players,
      base: body.base,
    });

    if (!result.ok) {
      const status =
        result.code === 'TIMING_UNAVAILABLE'
          ? 503
          : result.code === 'RETRY_REQUIRED' || result.code === 'LINEUP_CHANGED'
            ? 409
            : 400;
      return NextResponse.json(
        {
          error:
            result.code === 'TIMING_UNAVAILABLE' ? 'Lineup timing unavailable' : 'Invalid lineup',
          code: result.code,
          details: result.errors,
        },
        { status }
      );
    }

    return NextResponse.json({ success: true, data: result.data });
  });
}
