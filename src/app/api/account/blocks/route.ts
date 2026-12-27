import { type NextRequest, NextResponse } from 'next/server';

import { PRIVATE_NO_STORE_HEADERS } from '@/lib/apiResponse';
import { logger } from '@/lib/logger';
import { getAuthenticatedUserId } from '@/lib/serverAuth';
import { listBlockedCoaches } from '@/server/leagues/social/socialBlockCommands';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** The coaches the signed-in account has blocked. */
export async function GET(request: NextRequest): Promise<NextResponse> {
  try {
    const userId = await getAuthenticatedUserId(request);
    if (!userId) {
      return NextResponse.json(
        { success: false, error: { message: 'Sign in to see who you have blocked.' } },
        { status: 401, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }
    return NextResponse.json(
      { success: true, data: await listBlockedCoaches(userId) },
      { headers: PRIVATE_NO_STORE_HEADERS }
    );
  } catch (error) {
    logger.apiError('GET', '/api/account/blocks', error);
    return NextResponse.json(
      { success: false, error: { message: 'Your blocked coaches could not load. Try again.' } },
      { status: 500, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }
}
