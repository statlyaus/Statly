import type { NextRequest, NextResponse } from 'next/server';
import { PRIVATE_NO_STORE_HEADERS, successResponse, errorResponse } from '@/lib/apiResponse';
import { logger } from '@/lib/logger';
import { getAuthenticatedUserId } from '@/lib/serverAuth';
import { listMemberLeagueDrafts } from '@/server/draft/readModels/memberLeagueDraftsReadModel';

/**
 * Drafts of the leagues the viewer has an active team in, newest first.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  try {
    const userId = await getAuthenticatedUserId(request);
    if (!userId) {
      return errorResponse('Unauthorized', 401);
    }

    const drafts = await listMemberLeagueDrafts(userId);

    logger.info('Listed drafts', { count: drafts.length });

    return successResponse(
      { count: drafts.length, drafts },
      200,
      undefined,
      PRIVATE_NO_STORE_HEADERS
    );
  } catch (error) {
    logger.error('Failed to list drafts', {
      error: error instanceof Error ? error.message : String(error),
    });

    return errorResponse('Failed to list drafts', 500);
  }
}
