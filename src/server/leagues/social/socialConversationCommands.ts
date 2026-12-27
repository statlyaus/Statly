import 'server-only';

import { Prisma, type SocialConversationKind } from '@prisma/client';

import { prisma } from '@/lib/prisma';
import { isActivePrismaMembership } from '@/server/leagues/activeMembership';
import { sendPushesNow } from '@/server/notifications/pushDispatcher';
import { directMessagePushKey } from '@/server/notifications/pushOutbox';
import type {
  CreateSocialMessageInput,
  SocialConversationHideResult,
  SocialConversationMessageResult,
  SocialConversationOpenResult,
  SocialConversationReadResult,
} from '@/types/social';

import { requireAllowedWording } from './allowedWording';
import {
  requireLeagueSocialAccess,
  requireSocialPublishingAccess,
  type LeagueSocialAccess,
} from './socialAccess';
import {
  createSocialMessage,
  enqueueSocialEvent,
  executeIdempotentCommand,
  markSocialChannelRead,
} from './socialCommands';
import { isBlockedBetween } from './socialBlocks';
import { findSeasonConversation, requireConversationAccess } from './socialConversationQueries';
import {
  directConversationKey,
  directMessageRefused,
  requireUnblockedDirectMessage,
} from './socialConversations';
import { socialMessageInclude, toSocialMessage } from './socialDto';
import { SocialError } from './socialErrors';
import { pushConversationMessage } from './socialNotifications';
import {
  createDirectMessageSchema,
  createMessageSchema,
  markConversationReadSchema,
  openDirectConversationSchema,
} from './socialValidation';

type Transaction = Prisma.TransactionClient;

const CREATE_CONVERSATION_MESSAGE = 'CREATE_CONVERSATION_MESSAGE';

/**
 * The DM between the caller and another active coach of the league this season, created with both
 * coach rows if it is not there yet, and shown again to both if either had hidden it. Concurrent
 * opens insert once: the losing inserts do nothing and the reads after them see the winner's rows.
 * Only a send calls this; no route creates an empty DM.
 */
export async function openDirectConversation(
  tx: Transaction,
  access: LeagueSocialAccess,
  otherMemberId: string
): Promise<string> {
  if (otherMemberId === access.memberId) {
    throw new SocialError('VALIDATION', 'You cannot message yourself');
  }
  const other = await tx.leagueMember.findFirst({
    where: { id: otherMemberId, leagueId: access.leagueId },
    select: { id: true, userId: true, isActive: true, status: true },
  });
  if (!other) throw new SocialError('NOT_FOUND', 'Coach not found');
  if (other.userId === access.userId) {
    throw new SocialError('VALIDATION', 'You cannot message yourself');
  }
  if (!isActivePrismaMembership(other)) {
    throw new SocialError('FORBIDDEN', 'This coach has left the league');
  }
  if (await isBlockedBetween(access.userId, other.userId, tx)) throw directMessageRefused();

  const scope = { leagueId: access.leagueId, seasonId: access.seasonId };
  const uniqueKey = directConversationKey(access.memberId, other.id);
  await tx.socialConversation.createMany({
    data: [
      {
        ...scope,
        kind: 'DM',
        uniqueKey,
        createdByUserId: access.userId,
        createdByMemberId: access.memberId,
      },
    ],
    skipDuplicates: true,
  });
  const conversation = await tx.socialConversation.findUniqueOrThrow({
    where: { seasonId_uniqueKey: { seasonId: access.seasonId, uniqueKey } },
    select: { id: true },
  });
  await tx.socialConversationMember.createMany({
    data: [
      { userId: access.userId, memberId: access.memberId },
      { userId: other.userId, memberId: other.id },
    ]
      // One insert order whoever opens, so two coaches opening at once cannot deadlock.
      .sort((left, right) => left.userId.localeCompare(right.userId))
      .map((coach) => ({
        ...scope,
        ...coach,
        conversationId: conversation.id,
        addedByUserId: access.userId,
      })),
    skipDuplicates: true,
  });
  await showDirectConversationAgain(tx, conversation.id);
  return conversation.id;
}

/**
 * Opens the caller's existing DM with a coach this season, hidden or not, so its history can show
 * before anything is sent: both coaches see it again. It never creates one (no empty DMs): with no
 * DM yet the answer is null. A coach who has left the league still opens, read-only.
 */
export async function reopenDirectConversation(
  leagueId: string,
  userId: string,
  input: unknown
): Promise<SocialConversationOpenResult> {
  const parsed = openDirectConversationSchema.safeParse(input);
  if (!parsed.success) {
    throw new SocialError('VALIDATION', 'Coach is invalid', parsed.error.flatten());
  }
  const access = await requireLeagueSocialAccess(leagueId, userId);
  const { memberId } = parsed.data;
  if (memberId === access.memberId) {
    throw new SocialError('VALIDATION', 'You cannot message yourself');
  }
  const other = await prisma.leagueMember.findFirst({
    where: { id: memberId, leagueId },
    select: { id: true, userId: true },
  });
  if (!other) throw new SocialError('NOT_FOUND', 'Coach not found');
  if (other.userId === userId) throw new SocialError('VALIDATION', 'You cannot message yourself');

  const uniqueKey = directConversationKey(access.memberId, other.id);
  return prisma.$transaction(async (tx) => {
    const conversation = await tx.socialConversation.findFirst({
      where: { leagueId, seasonId: access.seasonId, kind: 'DM', uniqueKey },
      select: { id: true, members: { where: { userId }, select: { id: true } } },
    });
    // The key names the caller's own member id, so a DM found here is theirs; the row check guards it.
    if (!conversation || conversation.members.length === 0) return { conversationId: null };
    await showDirectConversationAgain(tx, conversation.id);
    return { conversationId: conversation.id };
  });
}

/** Sends a message to a coach, creating the DM with it when this is the first. */
export async function sendDirectMessage(
  leagueId: string,
  userId: string,
  input: unknown
): Promise<SocialConversationMessageResult> {
  const parsed = createDirectMessageSchema.safeParse(input);
  if (!parsed.success) {
    throw new SocialError('VALIDATION', 'Message is invalid', parsed.error.flatten());
  }
  const access = await requireLeagueSocialAccess(leagueId, userId);
  requireSocialPublishingAccess(access);
  const { memberId, ...message } = parsed.data;
  requireAllowedWording('message', [message.content, message.context]);
  if (memberId === access.memberId) {
    throw new SocialError('VALIDATION', 'You cannot message yourself');
  }

  const uniqueKey = directConversationKey(access.memberId, memberId);
  const result = await executeIdempotentCommand(
    access,
    conversationIdempotencyKey(access, uniqueKey, message.idempotencyKey),
    CREATE_CONVERSATION_MESSAGE,
    conversationMessageRequest(uniqueKey, message),
    async (tx) => {
      const conversationId = await openDirectConversation(tx, access, memberId);
      return createConversationMessage(tx, access, conversationId, 'DM', message);
    }
  );
  await sendPushesNow([directMessagePushKey(result.message.id)]);
  return result;
}

/**
 * Sends a message into a conversation the caller is in, by its id. League chat goes through the
 * league chat command; a DM refuses a send once the other coach has left the league.
 */
export async function sendConversationMessage(
  leagueId: string,
  userId: string,
  conversationId: unknown,
  input: unknown
): Promise<SocialConversationMessageResult> {
  const parsed = createMessageSchema.safeParse(input);
  if (!parsed.success) {
    throw new SocialError('VALIDATION', 'Message is invalid', parsed.error.flatten());
  }
  const access = await requireLeagueSocialAccess(leagueId, userId);
  requireSocialPublishingAccess(access);
  requireAllowedWording('message', [parsed.data.content, parsed.data.context]);
  const conversation = await findSeasonConversation(prisma, access, conversationId);
  if (conversation.kind === 'LEAGUE') {
    return {
      conversationId: conversation.id,
      message: await createSocialMessage(leagueId, userId, parsed.data),
    };
  }

  const scope = conversation.uniqueKey ?? conversation.id;
  const result = await executeIdempotentCommand(
    access,
    conversationIdempotencyKey(access, scope, parsed.data.idempotencyKey),
    CREATE_CONVERSATION_MESSAGE,
    conversationMessageRequest(scope, parsed.data),
    async (tx) => {
      await requireConversationAccess(tx, conversation.id, userId, 'write');
      if (conversation.kind === 'DM') {
        await requireUnblockedDirectMessage(tx, conversation.id, userId);
      }
      return createConversationMessage(tx, access, conversation.id, conversation.kind, parsed.data);
    }
  );
  await sendPushesNow([directMessagePushKey(result.message.id)]);
  return result;
}

/**
 * Moves the caller's read position in a conversation forward, never back, and tells only the
 * caller's own screens. League chat keeps its own read state (`markSocialChannelRead`).
 */
export async function markConversationRead(
  leagueId: string,
  userId: string,
  conversationId: unknown,
  input: unknown
): Promise<SocialConversationReadResult> {
  const parsed = markConversationReadSchema.safeParse(input);
  if (!parsed.success) {
    throw new SocialError('VALIDATION', 'Read state is invalid', parsed.error.flatten());
  }
  const access = await requireLeagueSocialAccess(leagueId, userId);
  const conversation = await findSeasonConversation(prisma, access, conversationId);
  if (conversation.kind === 'LEAGUE') {
    const read = await markSocialChannelRead(leagueId, userId, {
      channel: 'chat',
      ...(parsed.data.sequence === undefined ? {} : { sequence: parsed.data.sequence }),
    });
    return { conversationId: conversation.id, sequence: read.sequence };
  }

  return prisma.$transaction(async (tx) => {
    await requireConversationAccess(tx, conversation.id, userId, 'read');
    const conversationEvents = {
      leagueId,
      seasonId: access.seasonId,
      conversationId: conversation.id,
      eventType: { not: 'social:read-state' },
    };
    const requestedSequence =
      parsed.data.sequence ??
      (
        await tx.socialOutboxEvent.findFirst({
          where: conversationEvents,
          orderBy: { sequence: 'desc' },
          select: { sequence: true },
        })
      )?.sequence ??
      0;
    if (requestedSequence > 0) {
      const event = await tx.socialOutboxEvent.findFirst({
        where: { ...conversationEvents, sequence: requestedSequence },
        select: { sequence: true },
      });
      if (!event) throw new SocialError('VALIDATION', 'Read sequence is invalid');
    }

    // Only ever forward: a stale tab reporting an older position changes nothing.
    await tx.socialConversationMember.updateMany({
      where: {
        conversationId: conversation.id,
        userId,
        lastReadSequence: { lt: requestedSequence },
      },
      data: { lastReadSequence: requestedSequence, lastReadAt: new Date() },
    });
    const { lastReadSequence: sequence } = await tx.socialConversationMember.findUniqueOrThrow({
      where: { conversationId_userId: { conversationId: conversation.id, userId } },
      select: { lastReadSequence: true },
    });
    await enqueueSocialEvent(
      tx,
      access,
      'CHAT',
      'social:read-state',
      'read-state',
      `${access.memberId}:${conversation.id}`,
      { userId, conversationId: conversation.id, sequence },
      conversation.id
    );
    return { conversationId: conversation.id, sequence };
  });
}

/**
 * Hides a DM from the caller's list. It comes back, history and all, when either coach writes in it
 * or opens it again. Hiding is the caller's alone: the other coach still sees the DM.
 */
export async function hideConversation(
  leagueId: string,
  userId: string,
  conversationId: unknown
): Promise<SocialConversationHideResult> {
  const access = await requireLeagueSocialAccess(leagueId, userId);
  const conversation = await findSeasonConversation(prisma, access, conversationId);
  if (conversation.kind === 'LEAGUE') {
    throw new SocialError('VALIDATION', 'League chat cannot be hidden');
  }
  const row = await prisma.socialConversationMember.findFirst({
    where: { conversationId: conversation.id, leagueId, seasonId: access.seasonId, userId },
    select: { id: true },
  });
  if (!row) throw new SocialError('NOT_FOUND', 'Conversation not found');
  if (conversation.kind !== 'DM') {
    throw new SocialError('VALIDATION', 'Only a direct message can be hidden');
  }
  // Hiding an already hidden DM keeps its first hidden date.
  await prisma.socialConversationMember.updateMany({
    where: { id: row.id, leftAt: null },
    data: { leftAt: new Date() },
  });
  return { conversationId: conversation.id, hidden: true };
}

/** A DM either coach had hidden is back for both. */
async function showDirectConversationAgain(tx: Transaction, conversationId: string): Promise<void> {
  await tx.socialConversationMember.updateMany({
    where: { conversationId, leftAt: { not: null } },
    data: { leftAt: null },
  });
}

async function createConversationMessage(
  tx: Transaction,
  access: LeagueSocialAccess,
  conversationId: string,
  kind: SocialConversationKind,
  input: Omit<CreateSocialMessageInput, 'idempotencyKey'>
): Promise<{ resultType: string; resultId: string; value: SocialConversationMessageResult }> {
  // Left group members stay out; a hidden DM is shown again before its event is delivered.
  if (kind === 'DM') await showDirectConversationAgain(tx, conversationId);
  const record = await tx.socialMessage.create({
    data: {
      leagueId: access.leagueId,
      seasonId: access.seasonId,
      conversationId,
      authorUserId: access.userId,
      authorMemberId: access.memberId,
      content: input.content,
      contextJson: input.context ?? Prisma.DbNull,
      giphyId: input.gif?.id ?? null,
    },
    include: socialMessageInclude,
  });
  const message = toSocialMessage(record, access.userId);
  await enqueueSocialEvent(
    tx,
    access,
    'CHAT',
    'social:message',
    'message',
    record.id,
    message,
    conversationId
  );
  await pushConversationMessage(tx, access, { id: record.id, conversationId });
  return { resultType: 'message', resultId: record.id, value: { conversationId, message } };
}

/**
 * Idempotency keys are unique per league and coach. A DM message's key is scoped to the season and
 * the conversation, so one client key used in two DMs sends two messages, while a retry finds its
 * first result by member id or by conversation id alike (both name the same DM key).
 */
function conversationIdempotencyKey(
  access: LeagueSocialAccess,
  conversationScope: string,
  idempotencyKey: string
): string {
  return `${access.seasonId}:${conversationScope}:${idempotencyKey}`;
}

/** What the request hash covers: the conversation and the message, the same from either route. */
function conversationMessageRequest(
  conversationScope: string,
  input: Omit<CreateSocialMessageInput, 'idempotencyKey'>
) {
  return {
    conversation: conversationScope,
    content: input.content,
    context: input.context ?? null,
    gif: input.gif ?? null,
  };
}
