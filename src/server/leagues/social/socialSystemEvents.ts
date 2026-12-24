import { createHash } from 'node:crypto';

import type { Prisma } from '@prisma/client';

import { prisma } from '@/lib/prisma';
import type { SocialMessage } from '@/types/social';

import { ensureActiveLeagueSeason } from './socialAccess';
import { socialMessageInclude, toSocialMessage } from './socialDto';
import { SocialError } from './socialErrors';
import { SOCIAL_MESSAGE_MAX_LENGTH } from './socialValidation';

export async function publishLeagueSystemMessage({
  leagueId,
  seasonId: eventSeasonId,
  eventType,
  relatedEntityId,
  content,
  context,
}: {
  leagueId: string;
  /**
   * The season the event happened in. Pass it when the event belongs to a season's row (a pick, a
   * bite, a claim): a post that runs after the league has moved on must not open the new season's
   * feed. Without it the post goes to the active season.
   */
  seasonId?: string;
  eventType: string;
  relatedEntityId: string;
  content: string;
  /** Structured detail for readers that render the event themselves, stored as contextJson. */
  context?: Record<string, Prisma.InputJsonValue>;
}): Promise<SocialMessage> {
  const normalizedContent = content.trim();
  if (!normalizedContent || normalizedContent.length > SOCIAL_MESSAGE_MAX_LENGTH) {
    throw new SocialError('VALIDATION', 'System message content is invalid');
  }
  const seasonId = eventSeasonId ?? (await ensureActiveLeagueSeason(leagueId));
  const commandKey = `system:${eventType}:${relatedEntityId}`.slice(0, 128);

  return prisma.$transaction(async (tx) => {
    const existingCommand = await tx.socialCommand.findUnique({
      where: {
        leagueId_actorUserId_idempotencyKey: {
          leagueId,
          actorUserId: '__system__',
          idempotencyKey: commandKey,
        },
      },
      select: { resultId: true },
    });
    if (existingCommand?.resultId) {
      const existingMessage = await tx.socialMessage.findFirst({
        where: { id: existingCommand.resultId, leagueId, seasonId },
        include: socialMessageInclude,
      });
      if (existingMessage) return toSocialMessage(existingMessage, '');
    }

    // The unique key has no season, so a command left from an earlier season must be reused, not re-created.
    const requestHash = createHash('sha256')
      .update(`${eventType}:${relatedEntityId}:${normalizedContent}`)
      .digest('hex');
    const command = await tx.socialCommand.upsert({
      where: {
        leagueId_actorUserId_idempotencyKey: {
          leagueId,
          actorUserId: '__system__',
          idempotencyKey: commandKey,
        },
      },
      create: {
        leagueId,
        seasonId,
        actorUserId: '__system__',
        idempotencyKey: commandKey,
        commandType: 'PUBLISH_SYSTEM_MESSAGE',
        requestHash,
      },
      update: { seasonId, requestHash },
    });
    const message = await writeLeagueSystemMessage(tx, {
      leagueId,
      seasonId,
      eventType,
      relatedEntityId,
      content: normalizedContent,
      context,
    });
    await tx.socialCommand.update({
      where: { id: command.id },
      data: {
        resultType: 'message',
        resultId: message.id,
        responseJson: message,
      },
    });
    return message;
  });
}

/**
 * Tells browsers still in the ended season's room that the league has moved on, so they rejoin. The
 * event belongs to the season being left: that is the room they are in.
 */
export async function publishSeasonStarted({
  leagueId,
  endedSeasonId,
  seasonId,
}: {
  leagueId: string;
  endedSeasonId: string;
  seasonId: string;
}): Promise<void> {
  await prisma.socialOutboxEvent.create({
    data: {
      leagueId,
      seasonId: endedSeasonId,
      channel: 'ACTIVITY',
      actorUserId: null,
      eventType: 'social:season-started',
      aggregateType: 'season',
      aggregateId: seasonId,
      payloadJson: { seasonId },
    },
  });
}

/**
 * Writes a system message and its Activity outbox event inside the caller's transaction, so the caller
 * can commit its own record with the post or not at all. Content must already be trimmed and valid.
 */
export async function writeLeagueSystemMessage(
  tx: Prisma.TransactionClient,
  {
    leagueId,
    seasonId,
    eventType,
    relatedEntityId,
    content,
    context,
  }: {
    leagueId: string;
    seasonId: string;
    eventType: string;
    relatedEntityId: string;
    content: string;
    context?: Record<string, Prisma.InputJsonValue>;
  }
): Promise<SocialMessage> {
  const record = await tx.socialMessage.create({
    data: {
      leagueId,
      seasonId,
      type: 'SYSTEM',
      content,
      relatedEntityType: eventType,
      relatedEntityId,
      ...(context ? { contextJson: context } : {}),
    },
    include: socialMessageInclude,
  });
  const message = toSocialMessage(record, '');
  await tx.socialOutboxEvent.create({
    data: {
      leagueId,
      seasonId,
      channel: 'ACTIVITY',
      actorUserId: null,
      eventType: 'social:activity',
      aggregateType: 'activity',
      aggregateId: record.id,
      payloadJson: message,
    },
  });
  return message;
}
