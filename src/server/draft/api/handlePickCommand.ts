import type { NextRequest } from 'next/server';

import { Prisma } from '@prisma/client';
import { z } from 'zod';

import { successResponse, errorResponse, commonErrors } from '@/lib/apiResponse';
import { SESSION_COOKIE_NAME } from '@/lib/authConstants';
import { isServerDevelopmentAuthEnabled } from '@/lib/devAuth';
import { logger } from '@/lib/logger';
import { getAuthenticatedUserId } from '@/lib/serverAuth';
import { PickWindowClosedError } from '@/server/draft/domain/pickWindowClosed';
import { wakeDraftWorker } from '@/server/draft/draftWorkerSwitch';
import { draftApplicationService } from '@/server/draft/services/DraftApplicationService';
import { draftRealtimePublisher } from '@/server/draft/services/DraftRealtimePublisher';
import { resolveCanonicalPlayerId } from '@/server/players/playerIdentityService';

// Errors are "kind: detail". Split at the first colon only, so a detail that itself contains ':' survives.
export function splitDraftCommandError(message: string): [kind: string, detail: string] {
  const separator = message.indexOf(':');
  if (separator < 0) return ['internal', message];
  return [message.slice(0, separator), message.slice(separator + 1)];
}

/**
 * Serializable retries ran out (Prisma P2034, PostgreSQL 40001). Checked before the "kind: detail"
 * split, because Prisma's own message has colons in it and would split into a nonsense kind.
 */
export function isSerializationFailure(error: unknown): boolean {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') return true;
  return error instanceof Error && error.message.includes('40001');
}

/** A pick is saved by now, so a slow Redis may hold up its answer only this long. */
const PICK_PUBLISH_WAIT_MS = 2_000;

/**
 * Tells the room about a saved pick before the request answers. Cloud Run all but stops an
 * instance's CPU once it has answered, so work left for afterwards stalls while it holds the draft's
 * outbox events, and the room waits for the socket server's sweep. A failed or slow publish never
 * fails the pick: that same sweep delivers it.
 */
export async function publishPickToRoom(
  draftId: string | undefined,
  label: string,
  result: Parameters<typeof draftRealtimePublisher.publishCommandResult>[0]
): Promise<void> {
  const published = draftRealtimePublisher.publishCommandResult(result).then(
    () => undefined,
    (publishError: unknown) => {
      logger.warn(`Failed to publish draft ${label} side effects`, {
        draftId,
        error: publishError,
      });
    }
  );
  let timer: ReturnType<typeof setTimeout> | undefined;
  const waitedLongEnough = new Promise<void>((resolve) => {
    timer = setTimeout(() => {
      logger.warn(`Stopped waiting to publish draft ${label} side effects`, { draftId });
      resolve();
    }, PICK_PUBLISH_WAIT_MS);
  });
  await Promise.race([published, waitedLongEnough]);
  clearTimeout(timer);
}

export async function handlePickCommand(
  request: NextRequest,
  params: Promise<{ id: string }>
): Promise<Response> {
  const requestContext: { draftId?: string; userId?: string; hasSessionCookie?: boolean } = {};
  const headerRequestId =
    request.headers.get('x-request-id') ?? request.headers.get('x-requestid') ?? undefined;
  const headerCorrelationId = request.headers.get('x-correlation-id') ?? undefined;

  try {
    const { id: draftId } = await params;
    if (typeof draftId !== 'string' || draftId.trim().length === 0) {
      return errorResponse('Missing or invalid draftId', 400);
    }
    requestContext.draftId = draftId;

    let userId = await getAuthenticatedUserId(request);
    requestContext.hasSessionCookie = Boolean(request.cookies.get(SESSION_COOKIE_NAME)?.value);

    // In development only, the header stands in for a missing credential. It never overrides one.
    if (!userId && isServerDevelopmentAuthEnabled()) {
      const devUser = request.headers.get('x-dev-user-id');
      if (devUser) {
        userId = devUser;
      }
    }

    if (!userId) {
      logger.warn('Draft pick request failed (unauthorized)', {
        method: request.method,
        url: request.url,
        draftId: requestContext.draftId,
        requestId: headerRequestId,
        correlationId: headerCorrelationId,
        kind: 'unauthorized',
        detail: 'Missing or invalid authentication',
      });
      return errorResponse('Unauthorized', 401);
    }

    requestContext.userId = userId;

    const body = await request.json().catch(() => null);
    const schema = z.object({
      playerId: z.string().min(1),
      // The pick number the client meant, so a retry cannot land the choice on a later turn.
      expectedOverall: z.number().int().positive().optional(),
    });
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return commonErrors.badRequest('Invalid request body');
    }

    const canonicalPlayerId = await resolveCanonicalPlayerId(parsed.data.playerId);
    if (!canonicalPlayerId) {
      return commonErrors.notFound('Player not found');
    }

    const result = await draftApplicationService.makePick({
      draftId,
      actorUserId: userId,
      playerId: canonicalPlayerId,
      expectedOverall: parsed.data.expectedOverall,
    });

    const eventPick = result.data.eventPick ?? null;
    if (!eventPick) {
      logger.error('Draft pick command completed without an eventPick payload', {
        draftId: requestContext.draftId,
        userId: requestContext.userId,
        idempotent: Boolean(result.data.idempotent),
      });
      return errorResponse('Failed to make pick', 500);
    }

    await publishPickToRoom(requestContext.draftId, 'pick', result);

    return successResponse({
      pick: eventPick,
      currentPick: result.currentPick,
      isComplete: result.isComplete,
      nextTurn: result.isComplete ? null : undefined,
      idempotent: Boolean(result.data.idempotent),
    });
  } catch (error) {
    // The manual pick came after the deadline and the auto-pick was committed in its place. No worker
    // had made it, so there may be none for the next pick either.
    if (error instanceof PickWindowClosedError) {
      await publishPickToRoom(requestContext.draftId, 'auto-pick', error.autoPick);
      if (!error.autoPick.isComplete) {
        const nextDeadline = error.autoPick.data.pickDeadlineAt;
        await (nextDeadline
          ? wakeDraftWorker(error.autoPick.draftId, nextDeadline)
          : wakeDraftWorker(error.autoPick.draftId));
      }
    }
    const msg = error instanceof Error ? error.message : String(error);
    const [kind, detail] = isSerializationFailure(error)
      ? ['conflict', 'Draft state changed. Refresh and try again.']
      : splitDraftCommandError(msg);

    const logBase = {
      method: request.method,
      url: request.url,
      draftId: requestContext.draftId,
      userId: requestContext.userId,
      hasSessionCookie: requestContext.hasSessionCookie,
      requestId: headerRequestId,
      correlationId: headerCorrelationId,
      kind,
      detail,
      error: {
        name: error instanceof Error ? error.name : 'Unknown',
        message: msg,
        stack: error instanceof Error ? error.stack : undefined,
      },
    } as const;

    if (kind === 'not_found') {
      logger.warn('Draft pick request failed (not_found)', logBase);
      return commonErrors.notFound(detail);
    }
    if (kind === 'bad_request') {
      logger.warn('Draft pick request failed (bad_request)', logBase);
      return commonErrors.badRequest(detail);
    }
    if (kind === 'conflict') {
      logger.warn('Draft pick request failed (conflict)', logBase);
      return errorResponse(detail || 'Draft state changed', 409);
    }
    if (kind === 'forbidden') {
      logger.warn('Draft pick request failed (forbidden)', logBase);
      return errorResponse(detail || 'Forbidden', 403);
    }

    logger.error('Failed to make pick', logBase);
    return errorResponse('Failed to make pick', 500);
  }
}
