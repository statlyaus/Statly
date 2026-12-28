import { NextResponse, type NextRequest } from 'next/server';

import { PRIVATE_NO_STORE_HEADERS } from '@/lib/apiResponse';
import { prisma } from '@/lib/prisma';
import { rateLimitConfigs, withRateLimit } from '@/lib/rateLimit';
import { getAuthenticatedUserId } from '@/lib/serverAuth';
import { getLeagueMembershipAccess } from '@/server/leagues/membership';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const checkSlotsRateLimit = withRateLimit(rateLimitConfigs.api);

// GET /api/leagues/[id]/migration-slots - List non-removed migration slots for active league members
export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  const userId = await getAuthenticatedUserId(req);
  if (!userId) {
    return NextResponse.json(
      { error: 'Unauthorized' },
      { status: 401, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const limit = await checkSlotsRateLimit(req, { userId });
  if (!limit.success) {
    const response = NextResponse.json(limit.body, {
      status: limit.status,
      headers: PRIVATE_NO_STORE_HEADERS,
    });
    for (const [name, value] of Object.entries(limit.headers)) response.headers.set(name, value);
    return response;
  }

  try {
    const { id: leagueId } = await context.params;
    const access = await getLeagueMembershipAccess(leagueId, userId);
    if (!access.isMember) {
      return NextResponse.json(
        { success: false, error: 'League not found.' },
        { status: 404, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }

    const slots = await prisma.leagueMigrationSlot.findMany({
      where: { leagueId, status: { in: ['UNCLAIMED', 'CLAIMED'] } },
      orderBy: [{ prevFinishRank: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        teamName: true,
        placeholderCoach: true,
        prevFinishRank: true,
        legacyBadge: true,
        status: true,
      },
    });
    return NextResponse.json(
      { success: true, data: { slots } },
      { status: 200, headers: PRIVATE_NO_STORE_HEADERS }
    );
  } catch (error) {
    console.error('Error listing migration slots:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to load imported team slots.' },
      { status: 500, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }
}
