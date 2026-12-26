import type { NextRequest } from 'next/server';

import { commonErrors, errorResponse, successResponse } from '@/lib/apiResponse';
import { logger } from '@/lib/logger';
import { getAuthenticatedUserId } from '@/lib/serverAuth';
import { publishPickToRoom, splitDraftCommandError } from '@/server/draft/api/handlePickCommand';
import { wakeDraftWorker } from '@/server/draft/draftWorkerSwitch';
import { draftApplicationService } from '@/server/draft/services/DraftApplicationService';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

function commandErrorResponse(error: unknown, draftId: string) {
  const message = error instanceof Error ? error.message : String(error);
  const [kind, detail] = splitDraftCommandError(message);

  if (kind === 'not_found') return commonErrors.notFound(detail);
  if (kind === 'bad_request') return commonErrors.badRequest(detail);
  if (kind === 'conflict') return errorResponse(detail || 'Draft state changed', 409);
  if (kind === 'forbidden') return commonErrors.forbidden(detail || 'Forbidden');

  logger.error('Failed to auto-pick', {
    draftId,
    error: error instanceof Error ? error.message : String(error),
  });
  return errorResponse('Failed to auto-pick', 500);
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
): Promise<Response> {
  const { id: draftId } = await params;
  if (typeof draftId !== 'string' || draftId.trim().length === 0) {
    return errorResponse('Missing or invalid draftId', 400);
  }

  const actorUserId = await getAuthenticatedUserId(request);
  if (!actorUserId) {
    return commonErrors.unauthorized();
  }

  // A manager may only make a pick whose clock has run out, and only the one they were looking at.
  const body: unknown = await request.json().catch(() => null);
  const expectedSchedulingVersion =
    body && typeof body === 'object' && 'expectedSchedulingVersion' in body
      ? body.expectedSchedulingVersion
      : undefined;
  if (
    typeof expectedSchedulingVersion !== 'number' ||
    !Number.isInteger(expectedSchedulingVersion)
  ) {
    return commonErrors.badRequest('expectedSchedulingVersion must be an integer');
  }

  try {
    const result = await draftApplicationService.autoPick({
      draftId,
      actorUserId,
      expectedSchedulingVersion,
      requireExpired: true,
    });

    await publishPickToRoom(draftId, 'auto-pick', result);
    // The clock ran out and no worker made the pick, so there may be none for the next one either.
    if (!result.isComplete) {
      await (result.data.pickDeadlineAt
        ? wakeDraftWorker(draftId, result.data.pickDeadlineAt)
        : wakeDraftWorker(draftId));
    }

    return successResponse({
      pick: result.data.pick,
      currentPick: result.currentPick,
      isComplete: result.isComplete,
      nextTurn: result.isComplete ? null : undefined,
      wasQueued: Boolean(result.data.wasQueued),
      idempotent: Boolean(result.data.idempotent),
    });
  } catch (error) {
    return commandErrorResponse(error, draftId);
  }
}
