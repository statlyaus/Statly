export const runtime = 'nodejs';

import { type NextRequest, NextResponse } from 'next/server';

import { commonErrors, successResponse } from '@/lib/apiResponse';
import { logger } from '@/lib/logger';
import { rateLimitConfigs, withRateLimit } from '@/lib/rateLimit';
import { loadPlayerMatches } from '@/server/players/playerMatchesReadModel';

const checkRateLimit = withRateLimit(rateLimitConfigs.public);

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const rateLimit = await checkRateLimit(request);
  if (!rateLimit.success) {
    return NextResponse.json(rateLimit.body, {
      status: rateLimit.status,
      headers: rateLimit.headers,
    });
  }

  try {
    const { id } = await params;
    const matches = await loadPlayerMatches(id);
    return successResponse(matches);
  } catch (error) {
    const { id } = await params;
    logger.error('Failed to fetch player matches', error, { playerId: id });
    return commonErrors.internalServerError('Failed to fetch player matches');
  }
}
