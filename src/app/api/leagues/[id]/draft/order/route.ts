import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

import { PRIVATE_NO_STORE_HEADERS } from '@/lib/apiResponse';
import { logger } from '@/lib/logger';
import { getAuthenticatedUserId } from '@/lib/serverAuth';
import { DraftOrderError, setDraftOrder } from '@/server/draft/draftOrderCommands';
import { LeagueBusyError } from '@/server/leagues/leagueRowLock';

export const runtime = 'nodejs';

function fail(error: string, status: number, code?: string): NextResponse {
  return NextResponse.json(
    { success: false, error, ...(code ? { code } : {}) },
    { status, headers: PRIVATE_NO_STORE_HEADERS }
  );
}

/** `{ draftId, randomise: true }` or `{ draftId, memberIds: [...] }`; null for anything else. */
function parseBody(body: unknown): { draftId: string; order: 'random' | string[] } | null {
  if (!body || typeof body !== 'object') return null;
  const { draftId, randomise, memberIds } = body as Record<string, unknown>;
  if (typeof draftId !== 'string' || !draftId) return null;
  if (randomise === true) return { draftId, order: 'random' };
  if (!Array.isArray(memberIds) || !memberIds.every((id) => typeof id === 'string')) return null;
  return { draftId, order: memberIds };
}

// PUT /api/leagues/[id]/draft/order - A commissioner sets or randomises a scheduled draft's order.
// The command checks who is asking against the league it locks.
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  try {
    const userId = await getAuthenticatedUserId(request);
    if (!userId) return fail('Unauthorized', 401);

    const body = parseBody(await request.json().catch(() => null));
    if (!body) return fail('Send the draft and its order, or ask for a random one.', 400);

    const { id: leagueId } = await params;
    const data = await setDraftOrder({ leagueId, userId, ...body });
    return NextResponse.json({ success: true, data }, { headers: PRIVATE_NO_STORE_HEADERS });
  } catch (error) {
    if (error instanceof DraftOrderError || error instanceof LeagueBusyError) {
      return fail(error.message, error.status, error.code);
    }
    logger.apiError('PUT', '/api/leagues/[id]/draft/order', error);
    return fail("The draft order wasn't saved. Try again in a moment.", 500);
  }
}
