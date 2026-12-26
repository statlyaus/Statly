import type { NextRequest } from 'next/server';
import { z } from 'zod';

import { errorResponse, successResponse } from '@/lib/apiResponse';
import { logger } from '@/lib/logger';
import { getAuthenticatedUserId } from '@/lib/serverAuth';
import {
  LeaguePlayerResearchAccessError,
  loadLeaguePlayerResearchSnapshot,
} from '@/server/leagues/leaguePlayerResearchReadModel';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

const QuerySchema = z.object({
  statSeason: z.coerce.number().int().min(2000).max(2100).optional(),
});

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id: leagueId } = await params;
    if (!leagueId || typeof leagueId !== 'string') {
      return errorResponse('Invalid league id', 400);
    }

    const userId = await getAuthenticatedUserId(request);
    if (!userId) {
      return errorResponse('Unauthorized', 401);
    }

    const url = new URL(request.url);
    const parsedQuery = QuerySchema.safeParse(Object.fromEntries(url.searchParams.entries()));
    if (!parsedQuery.success) {
      return errorResponse('Invalid query parameters', 400, 'BAD_REQUEST');
    }

    const snapshot = await loadLeaguePlayerResearchSnapshot({
      leagueId,
      userId,
      requestedStatSeason: parsedQuery.data.statSeason,
    });

    if (!snapshot) {
      return errorResponse('League not found', 404);
    }

    const response = successResponse(snapshot);
    response.headers.set('Cache-Control', 'no-store');
    return response;
  } catch (error) {
    if (error instanceof LeaguePlayerResearchAccessError) {
      return errorResponse(error.message, 403);
    }
    logger.error('Failed to retrieve league player research pool', {
      error: error instanceof Error ? error.message : String(error),
    });
    return errorResponse('Failed to retrieve league player research pool', 500);
  }
}
