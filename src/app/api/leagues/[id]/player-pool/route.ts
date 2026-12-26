export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import type { NextRequest, NextResponse } from 'next/server';

import {
  commonErrors,
  errorResponse,
  PRIVATE_NO_STORE_HEADERS,
  successResponse,
} from '@/lib/apiResponse';
import { logger } from '@/lib/logger';
import { getAuthenticatedUserId } from '@/lib/serverAuth';
import {
  DEFAULT_PLAYERS_PAGE,
  LeaguePlayersError,
  loadLeaguePlayers,
  MAX_PLAYERS_PAGE,
  PLAYER_AVAILABILITY_FILTERS,
} from '@/server/players/leaguePlayers';

function readInt(raw: string | null, fallback: number, min: number, max: number): number {
  const parsed = Number.parseInt(raw ?? '', 10);
  return Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
}

/** One page of the player pool with who has each player in this league. Members only. */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  const { id: leagueId } = await params;
  try {
    const userId = await getAuthenticatedUserId(request);
    if (!userId) return commonErrors.unauthorized();

    const query = new URL(request.url).searchParams;
    const page = await loadLeaguePlayers(leagueId, userId, {
      search: query.get('search')?.slice(0, 100),
      position: query.get('position')?.toUpperCase() || undefined,
      availability: PLAYER_AVAILABILITY_FILTERS.find(
        (entry) => entry === query.get('availability')
      ),
      sort: query.get('sort') ?? undefined,
      offset: readInt(query.get('offset'), 0, 0, Number.MAX_SAFE_INTEGER),
      limit: readInt(query.get('limit'), DEFAULT_PLAYERS_PAGE, 1, MAX_PLAYERS_PAGE),
    });
    return successResponse(page, 200, undefined, PRIVATE_NO_STORE_HEADERS);
  } catch (error) {
    if (error instanceof LeaguePlayersError) return errorResponse(error.message, error.status);
    logger.error('Failed to load league players', error, { leagueId });
    return commonErrors.internalServerError('Players did not load. Try again in a moment.');
  }
}
