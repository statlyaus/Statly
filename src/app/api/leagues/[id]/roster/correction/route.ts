import type { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

import {
  commonErrors,
  errorResponse,
  PRIVATE_NO_STORE_HEADERS,
  successResponse,
} from '@/lib/apiResponse';
import { logger } from '@/lib/logger';
import { prisma } from '@/lib/prisma';
import { getAuthenticatedUserId } from '@/lib/serverAuth';
import { LeagueBusyError } from '@/server/leagues/leagueRowLock';
import { RosterSwapError } from '@/server/leagues/rosterSwap';
import { resolveCanonicalPlayerId } from '@/server/players/playerIdentityService';
import {
  correctRoster,
  loadRosterCorrectionOptions,
  RosterCorrectionError,
} from '@/server/rosters/rosterCorrection';
import { findWaiverPlayerAliasIds } from '@/server/waivers/waiverPlayerIdentity';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

const BodySchema = z.object({
  playerId: z.string().trim().min(1),
  fromMemberId: z.string().min(1).nullable(),
  toMemberId: z.string().min(1).nullable(),
  reason: z.string(),
});

function failure(error: unknown, leagueId: string): NextResponse {
  if (
    error instanceof RosterCorrectionError ||
    error instanceof RosterSwapError ||
    error instanceof LeagueBusyError
  ) {
    return errorResponse(error.message, error.status, error.code);
  }
  logger.error('Roster correction failed', error, { leagueId });
  return commonErrors.internalServerError('That did not work. Try again in a moment.');
}

/** The teams a commissioner can move a player between. Commissioners only. */
export async function GET(request: NextRequest, { params }: Context): Promise<NextResponse> {
  const { id: leagueId } = await params;
  try {
    const userId = await getAuthenticatedUserId(request);
    if (!userId) return commonErrors.unauthorized();
    const options = await loadRosterCorrectionOptions(leagueId, userId);
    return successResponse(options, 200, undefined, PRIVATE_NO_STORE_HEADERS);
  } catch (error) {
    return failure(error, leagueId);
  }
}

/** A commissioner moves one player on, off or between rosters, with a reason. */
export async function POST(request: NextRequest, { params }: Context): Promise<NextResponse> {
  const { id: leagueId } = await params;
  try {
    const userId = await getAuthenticatedUserId(request);
    if (!userId) return commonErrors.unauthorized();
    const body = BodySchema.safeParse(await request.json().catch(() => null));
    if (!body.success) {
      return commonErrors.badRequest('Choose a player, where they go and a reason');
    }

    const { playerId: requestedId, ...move } = body.data;
    const playerId = await resolveCanonicalPlayerId(requestedId);
    if (!playerId) return errorResponse('Player not found.', 404, 'NOT_FOUND');
    // Roster rows can still hold an alias id, so ownership is checked across every alias.
    const activePlayers = await prisma.player.findMany({
      where: { active: true },
      select: { id: true, name: true, club: true, position: true },
    });
    await correctRoster({
      leagueId,
      userId,
      playerId,
      playerAliasIds: [requestedId, ...findWaiverPlayerAliasIds(activePlayers, playerId)],
      ...move,
    });
    return successResponse({ playerId, ...move });
  } catch (error) {
    return failure(error, leagueId);
  }
}
