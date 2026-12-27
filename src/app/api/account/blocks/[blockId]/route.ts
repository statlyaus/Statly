import { type NextRequest, NextResponse } from 'next/server';

import { PRIVATE_NO_STORE_HEADERS } from '@/lib/apiResponse';
import { logger } from '@/lib/logger';
import { getAuthenticatedUserId } from '@/lib/serverAuth';
import { unblockCoach } from '@/server/leagues/social/socialBlockCommands';
import { SocialError } from '@/server/leagues/social/socialErrors';

export const runtime = 'nodejs';

/** Unblocks a coach. Only the account that made the block can lift it. */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ blockId: string }> }
): Promise<NextResponse> {
  try {
    const userId = await getAuthenticatedUserId(request);
    if (!userId) {
      return NextResponse.json(
        { success: false, error: { message: 'Sign in to unblock a coach.' } },
        { status: 401, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }
    const { blockId } = await params;
    return NextResponse.json(
      { success: true, data: await unblockCoach(userId, blockId) },
      { headers: PRIVATE_NO_STORE_HEADERS }
    );
  } catch (error) {
    if (error instanceof SocialError) {
      return NextResponse.json(
        { success: false, error: { code: error.code, message: error.message } },
        { status: error.status, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }
    logger.apiError('DELETE', '/api/account/blocks/[blockId]', error);
    return NextResponse.json(
      { success: false, error: { message: 'That coach is still blocked. Try again.' } },
      { status: 500, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }
}
