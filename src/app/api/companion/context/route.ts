import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

import { PRIVATE_NO_STORE_HEADERS } from '@/lib/apiResponse';
import { logger } from '@/lib/logger';
import { getAuthenticatedUserId } from '@/lib/serverAuth';
import {
  CompanionContextError,
  loadCompanionContext,
} from '@/server/companion/companionContextReadModel';

export const runtime = 'nodejs';

function fail(error: string, status: number, code?: string): NextResponse {
  return NextResponse.json(
    { success: false, error, ...(code ? { code } : {}) },
    { status, headers: PRIVATE_NO_STORE_HEADERS }
  );
}

// GET /api/companion/context - Active leagues, league-tailored 9-cat player badges + availability, and live matchup scoreboard for the Statly Companion Chrome Extension.
export async function GET(request: NextRequest): Promise<NextResponse> {
  try {
    const userId = await getAuthenticatedUserId(request);
    if (!userId) return fail('Unauthorized', 401);

    const requestedLeagueId = request.nextUrl.searchParams.get('leagueId')?.trim() || null;
    const data = await loadCompanionContext({ userId, requestedLeagueId });

    return NextResponse.json({ success: true, data }, { headers: PRIVATE_NO_STORE_HEADERS });
  } catch (error) {
    if (error instanceof CompanionContextError) {
      return fail(error.message, error.status, error.code);
    }
    logger.apiError('GET', '/api/companion/context', error);
    return fail('Could not load Statly Companion data. Try again in a moment.', 500);
  }
}
