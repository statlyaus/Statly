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
import { LeaguePlayersError, loadLeaguePlayer } from '@/server/players/leaguePlayers';

/** One player: season averages in this league's categories and who has them here. Members only. */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; playerId: string }> }
): Promise<NextResponse> {
  const { id: leagueId, playerId } = await params;
  try {
    const userId = await getAuthenticatedUserId(request);
    if (!userId) return commonErrors.unauthorized();

    const player = await loadLeaguePlayer(leagueId, userId, playerId);
    return successResponse(player, 200, undefined, PRIVATE_NO_STORE_HEADERS);
  } catch (error) {
    if (error instanceof LeaguePlayersError) return errorResponse(error.message, error.status);
    logger.error('Failed to load league player', error, { leagueId, playerId });
    return commonErrors.internalServerError('This player did not load. Try again in a moment.');
  }
}
