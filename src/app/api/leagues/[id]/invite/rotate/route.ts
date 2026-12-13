import { randomBytes } from 'node:crypto';
import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

import { logger } from '@/lib/logger';
import { prisma } from '@/lib/prisma';
import { getAuthenticatedUserId } from '@/lib/serverAuth';
import { canManageLeague } from '@/server/leagues/membership';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'private, no-store' };
const INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateInviteCode(length = 8): string {
  const bytes = randomBytes(length);
  let code = '';
  for (let i = 0; i < length; i += 1) {
    code += INVITE_ALPHABET[bytes[i]! % INVITE_ALPHABET.length];
  }
  return code;
}

/** Rotates a league's invite code; commissioner/co-commissioner only. */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  try {
    const userId = await getAuthenticatedUserId(request);
    if (!userId) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized' },
        { status: 401, headers: NO_STORE }
      );
    }

    const { id: leagueId } = await params;
    if (!(await canManageLeague(leagueId, userId))) {
      return NextResponse.json(
        { success: false, error: 'Forbidden' },
        { status: 403, headers: NO_STORE }
      );
    }

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const inviteCode = generateInviteCode();
      try {
        const updated = await prisma.league.update({
          where: { id: leagueId },
          data: { inviteCode },
          select: { inviteCode: true },
        });
        logger.info('League invite code rotated', { leagueId, rotatedByUserId: userId });
        return NextResponse.json(
          { success: true, data: { inviteCode: updated.inviteCode } },
          { headers: NO_STORE }
        );
      } catch (error) {
        const code = (error as { code?: string } | null)?.code;
        if (code === 'P2002' && attempt < 4) continue;
        throw error;
      }
    }

    return NextResponse.json(
      { success: false, error: 'Could not generate a unique invite code.' },
      { status: 500, headers: NO_STORE }
    );
  } catch (error) {
    logger.error('Failed to rotate invite code', {
      error: error instanceof Error ? error.message : String(error),
    });
    return NextResponse.json(
      { success: false, error: 'Failed to rotate invite code.' },
      { status: 500, headers: NO_STORE }
    );
  }
}
