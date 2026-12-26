import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { z } from 'zod';

import { PRIVATE_NO_STORE_HEADERS } from '@/lib/apiResponse';
import { logger } from '@/lib/logger';
import { getAuthenticatedUserId } from '@/lib/serverAuth';
import {
  DraftPickTradeError,
  resetDraftPickTrades,
  swapDraftPicks,
} from '@/server/draft/draftPickTradeCommands';
import { LeagueBusyError } from '@/server/leagues/leagueRowLock';

export const runtime = 'nodejs';

function fail(error: string, status: number, code?: string): NextResponse {
  return NextResponse.json(
    { success: false, error, ...(code ? { code } : {}) },
    { status, headers: PRIVATE_NO_STORE_HEADERS }
  );
}

const PickCoordinateSchema = z.object({
  round: z.number().int().positive(),
  originalSlot: z.number().int().positive(),
});

const SwapDraftPicksBodySchema = z.object({
  draftId: z.string().min(1),
  fromMemberId: z.string().min(1),
  toMemberId: z.string().min(1),
  fromPicks: z.array(PickCoordinateSchema).min(1),
  toPicks: z.array(PickCoordinateSchema).min(1),
});

const ResetDraftPicksBodySchema = z.object({
  draftId: z.string().min(1),
});

// POST /api/leagues/[id]/draft/pick-trades - Commissioner swaps equal draft picks before draft start.
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  try {
    const userId = await getAuthenticatedUserId(request);
    if (!userId) return fail('Unauthorized', 401);

    const parsed = SwapDraftPicksBodySchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return fail('Select two teams and an equal set of valid round picks to swap.', 400);
    }

    const { id: leagueId } = await params;
    const data = await swapDraftPicks({ leagueId, userId, ...parsed.data });
    return NextResponse.json({ success: true, data }, { headers: PRIVATE_NO_STORE_HEADERS });
  } catch (error) {
    if (error instanceof DraftPickTradeError || error instanceof LeagueBusyError) {
      return fail(error.message, error.status, error.code);
    }
    logger.apiError('POST', '/api/leagues/[id]/draft/pick-trades', error);
    return fail("The pick swap wasn't saved. Try again in a moment.", 500);
  }
}

// DELETE /api/leagues/[id]/draft/pick-trades - Commissioner resets all pre-draft pick swaps.
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  try {
    const userId = await getAuthenticatedUserId(request);
    if (!userId) return fail('Unauthorized', 401);

    const queryDraftId = request.nextUrl.searchParams.get('draftId');
    let draftId = queryDraftId ?? '';
    if (!draftId) {
      const parsed = ResetDraftPicksBodySchema.safeParse(await request.json().catch(() => null));
      if (parsed.success) draftId = parsed.data.draftId;
    }
    if (!draftId) {
      return fail('Provide the draft ID to reset pick swaps.', 400);
    }

    const { id: leagueId } = await params;
    const data = await resetDraftPickTrades({ leagueId, userId, draftId });
    return NextResponse.json({ success: true, data }, { headers: PRIVATE_NO_STORE_HEADERS });
  } catch (error) {
    if (error instanceof DraftPickTradeError || error instanceof LeagueBusyError) {
      return fail(error.message, error.status, error.code);
    }
    logger.apiError('DELETE', '/api/leagues/[id]/draft/pick-trades', error);
    return fail("The pick swaps weren't reset. Try again in a moment.", 500);
  }
}
