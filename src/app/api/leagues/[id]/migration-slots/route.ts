import { NextResponse, type NextRequest } from 'next/server';

import { PRIVATE_NO_STORE_HEADERS } from '@/lib/apiResponse';
import { prisma } from '@/lib/prisma';
import { rateLimitConfigs, withRateLimit } from '@/lib/rateLimit';
import { getAuthenticatedUserId } from '@/lib/serverAuth';
import { isActivePrismaMembership } from '@/server/leagues/activeMembership';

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
    const league = await prisma.league.findUnique({
      where: { id: leagueId },
      select: {
        ownerId: true,
        members: {
          where: { userId },
          select: { isActive: true, status: true },
        },
        migrationSlots: {
          where: { status: { in: ['UNCLAIMED', 'CLAIMED'] } },
          orderBy: [{ prevFinishRank: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
          select: {
            id: true,
            teamName: true,
            placeholderCoach: true,
            prevFinishRank: true,
            legacyBadge: true,
            status: true,
          },
        },
      },
    });

    const isMember =
      league &&
      (league.ownerId === userId || league.members.some((m) => isActivePrismaMembership(m)));
    if (!isMember) {
      return NextResponse.json(
        { success: false, error: 'League not found.' },
        { status: 404, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      { success: true, data: { slots: league.migrationSlots } },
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
