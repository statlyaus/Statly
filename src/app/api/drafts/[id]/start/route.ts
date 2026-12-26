import type { NextRequest } from 'next/server';

import { commonErrors, errorResponse, successResponse } from '@/lib/apiResponse';
import { logger } from '@/lib/logger';
import { getAuthenticatedUserId } from '@/lib/serverAuth';
import { splitDraftCommandError } from '@/server/draft/api/handlePickCommand';
import { wakeDraftWorker } from '@/server/draft/draftWorkerSwitch';
import { draftApplicationService } from '@/server/draft/services/DraftApplicationService';
import { draftRealtimePublisher } from '@/server/draft/services/DraftRealtimePublisher';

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

  logger.error('Failed to start draft via API', {
    draftId,
    error: error instanceof Error ? error.message : String(error),
  });
  return errorResponse('Failed to start draft', 500);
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

  try {
    const result = await draftApplicationService.startDraft({ draftId, actorUserId });

    try {
      await draftRealtimePublisher.publishCommandResult(result);
    } catch (publishError) {
      logger.warn('Failed to publish draft start side effects', { draftId, error: publishError });
    }
    await (result.data.pickDeadlineAt
      ? wakeDraftWorker(draftId, result.data.pickDeadlineAt)
      : wakeDraftWorker(draftId));

    return successResponse({
      message: 'Draft started successfully',
      draft: {
        id: result.draftId,
        status: result.data.status,
        currentPick: result.currentPick,
        startedAt: result.data.startedAt,
        pickDeadlineAt: result.data.pickDeadlineAt,
      },
    });
  } catch (error) {
    return commandErrorResponse(error, draftId);
  }
}
