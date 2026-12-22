import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

import { logger } from '@/lib/logger';
import { getAuthenticatedUserId } from '@/lib/serverAuth';
import { LeagueBusyError } from '@/server/leagues/leagueRowLock';
import { loadPastSeasons, PastSeasonsForbiddenError } from '@/server/leagues/pastSeasons';
import { startNextSeason, StartNextSeasonError } from '@/server/leagues/startNextSeason';

const NO_STORE = { 'Cache-Control': 'private, no-store' };

function failure(status: number, error: string, code?: string): NextResponse {
  return NextResponse.json(
    { success: false, error, ...(code ? { code } : {}) },
    { status, headers: NO_STORE }
  );
}

/** The league's past seasons, newest first, with the result each one finished on. Members only. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const userId = await getAuthenticatedUserId(request);
    if (!userId) return failure(401, 'Unauthorized');

    const { id: leagueId } = await params;
    const data = await loadPastSeasons(leagueId, userId);
    return NextResponse.json({ success: true, data }, { headers: NO_STORE });
  } catch (error) {
    if (error instanceof PastSeasonsForbiddenError) return failure(403, error.message);
    logger.error('Failed to load past league seasons', {
      error: error instanceof Error ? error.message : String(error),
    });
    return failure(500, 'Past seasons did not load. Try again in a few minutes.');
  }
}

/**
 * Starts the league's next season. Owner only; the command checks that under the League lock. The body
 * names the season being left, so a double click or a retry cannot start two.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const userId = await getAuthenticatedUserId(request);
    if (!userId) return failure(401, 'Unauthorized');

    const { id: leagueId } = await params;
    const body = (await request.json().catch(() => null)) as { fromSeasonId?: unknown } | null;
    if (typeof body?.fromSeasonId !== 'string' || !body.fromSeasonId) {
      return failure(400, 'fromSeasonId is required');
    }

    const season = await startNextSeason({ leagueId, userId, fromSeasonId: body.fromSeasonId });
    return NextResponse.json({ success: true, data: season }, { status: 201, headers: NO_STORE });
  } catch (error) {
    if (error instanceof StartNextSeasonError || error instanceof LeagueBusyError) {
      return failure(error.status, error.message, error.code);
    }
    logger.error('Failed to start the next league season', {
      error: error instanceof Error ? error.message : String(error),
    });
    return failure(500, 'Failed to start the next season');
  }
}
