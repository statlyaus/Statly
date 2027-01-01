import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

import { withJsonError } from '@/lib/apiResponse';
import { getLeagueMembershipAccess } from '@/server/leagues/membership';
import { getAuthenticatedUserId } from '@/lib/serverAuth';
import { loadLeagueMatchupReadModel } from '@/server/leagues/matchupReadModel';

type RouteContext = { params: Promise<{ id: string }> };

function parseRound(request: NextRequest): number | undefined {
  const value = request.nextUrl.searchParams.get('round');
  if (!value) return undefined;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}

async function loadMatchups(request: NextRequest, { params }: RouteContext) {
  const userId = await getAuthenticatedUserId(request);
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id } = await params;
  const access = await getLeagueMembershipAccess(id, userId);
  if (!access.isMember) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const data = await loadLeagueMatchupReadModel({
    leagueId: id,
    userId,
    round: parseRound(request),
    matchupId: request.nextUrl.searchParams.get('matchup') || undefined,
    canManage: access.canManage,
    includeProjection: true,
  });
  if (!data) return NextResponse.json({ error: 'League not found' }, { status: 404 });

  return NextResponse.json(
    { success: true, data },
    { headers: { 'Cache-Control': 'private, no-store' } }
  );
}

async function refusePublish(request: NextRequest, { params }: RouteContext) {
  const userId = await getAuthenticatedUserId(request);
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id } = await params;
  const access = await getLeagueMembershipAccess(id, userId);
  if (!access.canManage) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  return NextResponse.json(
    {
      error:
        'Fixtures are published from Competition rules. To change a published fixture, edit it under Fixtures in Competition rules in League settings.',
    },
    { status: 409 }
  );
}

export async function GET(request: NextRequest, context: RouteContext) {
  return withJsonError('Matchups did not load. Try again in a few minutes.', () =>
    loadMatchups(request, context)
  );
}

export async function POST(request: NextRequest, context: RouteContext) {
  return withJsonError(
    'Your request did not go through. Nothing was saved. Try again in a few minutes.',
    () => refusePublish(request, context)
  );
}
