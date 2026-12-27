import type { NextRequest } from 'next/server';
import { z } from 'zod';

import { commonErrors, errorResponse, successResponse } from '@/lib/apiResponse';
import { logger } from '@/lib/logger';
import { getAuthenticatedUserId } from '@/lib/serverAuth';
import { splitDraftCommandError } from '@/server/draft/api/handlePickCommand';
import { draftApplicationService } from '@/server/draft/services/DraftApplicationService';
import { draftRealtimePublisher } from '@/server/draft/services/DraftRealtimePublisher';
import { sendPushesNow } from '@/server/notifications/pushDispatcher';
import { pickUndonePushKey } from '@/server/notifications/pushOutbox';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

/** The number of the pick the commissioner saw as the last one. */
const BodySchema = z.object({ overall: z.number().int().positive() });

function commandErrorResponse(error: unknown, draftId: string) {
  const message = error instanceof Error ? error.message : String(error);
  const [kind, detail] = splitDraftCommandError(message);

  if (kind === 'not_found') return commonErrors.notFound(detail);
  if (kind === 'bad_request') return commonErrors.badRequest(detail);
  if (kind === 'conflict') return errorResponse(detail || 'Draft state changed', 409);
  if (kind === 'forbidden') return commonErrors.forbidden(detail || 'Forbidden');

  logger.error('Failed to undo the pick', {
    draftId,
    error: error instanceof Error ? error.message : String(error),
  });
  return errorResponse('Failed to undo the pick', 500);
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
): Promise<Response> {
  const { id: draftId } = await context.params;
  if (typeof draftId !== 'string' || draftId.trim().length === 0) {
    return errorResponse('Missing or invalid draftId', 400);
  }

  const actorUserId = await getAuthenticatedUserId(request);
  if (!actorUserId) {
    return commonErrors.unauthorized();
  }

  const body = BodySchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return commonErrors.badRequest('Say which pick to undo');

  try {
    const result = await draftApplicationService.undoLastPick({
      draftId,
      actorUserId,
      overall: body.data.overall,
    });

    try {
      await draftRealtimePublisher.publishCommandResult(result);
      await sendPushesNow([pickUndonePushKey(draftId, result.data.schedulingVersion ?? 0)]);
    } catch (publishError) {
      logger.warn('Failed to publish draft undo side effects', { draftId, error: publishError });
    }

    return successResponse({
      draft: { id: result.draftId, status: result.data.status, currentPick: result.currentPick },
      undoneOverall: result.data.undoneOverall,
    });
  } catch (error) {
    return commandErrorResponse(error, draftId);
  }
}
