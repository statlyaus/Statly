export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import type { NextRequest, NextResponse } from 'next/server';

import { commonErrors, PRIVATE_NO_STORE_HEADERS, successResponse } from '@/lib/apiResponse';
import { logger } from '@/lib/logger';
import { getAuthenticatedUserId } from '@/lib/serverAuth';
import { loadPlayerAvailability } from '@/server/players/playerAvailabilityReadModel';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  const { id } = await context.params;
  const requestedPlayerId = decodeURIComponent(id);

  try {
    const userId = await getAuthenticatedUserId(request);
    if (!userId) return commonErrors.unauthorized();

    const availability = await loadPlayerAvailability({ userId, requestedPlayerId });
    if (!availability) {
      return commonErrors.notFound('This player does not match exactly one Statly player.');
    }

    return successResponse(availability, 200, undefined, PRIVATE_NO_STORE_HEADERS);
  } catch (error) {
    logger.error('Failed to fetch player availability', error, { playerId: requestedPlayerId });
    return commonErrors.internalServerError('Failed to fetch player availability');
  }
}
