import { NextResponse, type NextRequest } from 'next/server';

import { PRIVATE_NO_STORE_HEADERS } from '@/lib/apiResponse';
import { rateLimitConfigs, withRateLimit } from '@/lib/rateLimit';
import { getAuthenticatedUserId } from '@/lib/serverAuth';
import { removeLeagueMigrationSlot } from '@/server/leagues/memberCommands';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const checkSlotMutationLimit = withRateLimit(rateLimitConfigs.api);

// DELETE /api/leagues/[id]/migration-slots/[slotId] - Commissioner removes an unclaimed imported slot
export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string; slotId: string }> }
): Promise<NextResponse> {
  const userId = await getAuthenticatedUserId(req);
  if (!userId) {
    return NextResponse.json(
      { error: 'Unauthorized' },
      { status: 401, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const limit = await checkSlotMutationLimit(req, { userId });
  if (!limit.success) {
    const response = NextResponse.json(limit.body, {
      status: limit.status,
      headers: PRIVATE_NO_STORE_HEADERS,
    });
    for (const [name, value] of Object.entries(limit.headers)) response.headers.set(name, value);
    return response;
  }

  try {
    const { id: leagueId, slotId } = await context.params;
    const result = await removeLeagueMigrationSlot({
      leagueId,
      actorUserId: userId,
      slotId,
    });

    if (!result.ok) {
      const status =
        result.code === 'forbidden'
          ? 403
          : result.code === 'league-not-found' || result.code === 'slot-not-found'
            ? 404
            : 409;
      return NextResponse.json(
        { success: false, error: result.message, code: result.code },
        { status, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      { success: true, data: result.data },
      { status: 200, headers: PRIVATE_NO_STORE_HEADERS }
    );
  } catch (error) {
    console.error('Error removing migration slot:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to remove imported team slot.' },
      { status: 500, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }
}
