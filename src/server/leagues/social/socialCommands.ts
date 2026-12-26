import 'server-only';

import { createHash } from 'node:crypto';

import { Prisma, type SocialChannel } from '@prisma/client';

import { prisma } from '@/lib/prisma';
import { sendPushesNow } from '@/server/notifications/pushDispatcher';
import {
  announcementPushKey,
  mentionPushKey,
  replyPushKey,
} from '@/server/notifications/pushOutbox';
import type {
  SocialContentType,
  SocialMessage,
  SocialPost,
  SocialRealtimeEnvelope,
  SocialReply,
  SocialReportContentType,
} from '@/types/social';

import { requireAllowedWording } from './allowedWording';
import { queueModerationReportEmail } from './moderationReportEmail';
import {
  requireLeagueSocialAccess,
  requireSocialManager,
  requireSocialPublishingAccess,
  type LeagueSocialAccess,
} from './socialAccess';
import {
  ensureLeagueConversation,
  hasOpenMessageReport,
  LEAGUE_CHAT_EVENTS,
  messageConversationKind,
  requireMessageConversationAccess,
  requireUnblockedDirectMessage,
} from './socialConversations';
import {
  loadMentionNames,
  socialMessageInclude,
  socialPostInclude,
  socialReplyInclude,
  toSocialMessage,
  toSocialPost,
  toSocialReply,
} from './socialDto';
import { SocialError } from './socialErrors';
import {
  notifyMembersOfPost,
  notifyMentionedMembers,
  notifyPostAuthorOfReply,
  postNotificationKind,
} from './socialNotifications';
import { closeOpenReports } from './socialReportState';
import {
  createMessageSchema,
  createPostSchema,
  createReplySchema,
  editMessageSchema,
  editPostSchema,
  editReplySchema,
  markReadSchema,
  moderationActionSchema,
  reportContentSchema,
  socialPreferencesSchema,
} from './socialValidation';

type Transaction = Prisma.TransactionClient;

interface RemovalOptions {
  reason?: string;
  /**
   * The caller is a commissioner who has just closed the reports on this content, in this
   * transaction. That is what lets them remove a DM or group message they cannot read, and content
   * that is already gone is a conflict instead of a repeat.
   */
  fromReport?: boolean;
}

export async function createSocialMessage(
  leagueId: string,
  userId: string,
  input: unknown
): Promise<SocialMessage> {
  const parsed = createMessageSchema.safeParse(input);
  if (!parsed.success) {
    throw new SocialError('VALIDATION', 'Message is invalid', parsed.error.flatten());
  }
  requireAllowedWording('message', [parsed.data.content, parsed.data.context]);
  const access = await requireLeagueSocialAccess(leagueId, userId);
  requireSocialPublishingAccess(access);

  const message = await executeIdempotentCommand(
    access,
    parsed.data.idempotencyKey,
    'CREATE_MESSAGE',
    parsed.data,
    async (tx) => {
      const conversationId = await ensureLeagueConversation(tx, access);
      const record = await tx.socialMessage.create({
        data: {
          leagueId,
          seasonId: access.seasonId,
          conversationId,
          authorUserId: userId,
          authorMemberId: access.memberId,
          content: parsed.data.content,
          contextJson: parsed.data.context ?? Prisma.DbNull,
          giphyId: parsed.data.gif?.id ?? null,
        },
        include: socialMessageInclude,
      });
      // Only active members of the league resolve and are told; any other `<@...>` is plain text.
      const mentionNames = await loadMentionNames(tx, leagueId, [record.content]);
      await notifyMentionedMembers(tx, access, {
        id: record.id,
        mentionedMemberIds: [...mentionNames.keys()],
      });
      const message = toSocialMessage(record, userId, mentionNames);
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
      return { resultType: 'message', resultId: record.id, value: message };
    }
  );
  if (message.mentions?.length) await sendPushesNow([mentionPushKey(message.id)]);
  return message;
}

export async function editSocialMessage(
  leagueId: string,
  userId: string,
  messageId: string,
  input: unknown
): Promise<SocialMessage> {
  const parsed = editMessageSchema.safeParse(input);
  if (!parsed.success) {
    throw new SocialError('VALIDATION', 'Message is invalid', parsed.error.flatten());
  }
  requireAllowedWording('edit', parsed.data);
  const access = await requireLeagueSocialAccess(leagueId, userId);
  requireSocialPublishingAccess(access);

  return prisma.$transaction(async (tx) => {
    const existing = await tx.socialMessage.findFirst({
      where: { id: messageId, leagueId, seasonId: access.seasonId },
      select: { authorUserId: true, deletedAt: true, conversationId: true },
    });
    if (!existing) throw new SocialError('NOT_FOUND', 'Message not found');
    const isAuthor = existing.authorUserId === userId;
    const conversationKind = await requireMessageConversationAccess(
      tx,
      existing.conversationId,
      userId,
      isAuthor ? 'write' : 'read'
    );
    if (!isAuthor) {
      throw new SocialError('FORBIDDEN', 'You can only edit your own messages');
    }
    if (conversationKind === 'DM' && existing.conversationId) {
      await requireUnblockedDirectMessage(tx, existing.conversationId, userId);
    }
    if (existing.deletedAt) throw new SocialError('CONFLICT', 'Removed messages cannot be edited');

    const record = await tx.socialMessage.update({
      where: { id: messageId },
      data: {
        content: parsed.data.content,
        editedAt: new Date(),
      },
      include: socialMessageInclude,
    });
    // An edit shows its mentions but never notifies: the notice belongs to the first send.
    const mentionNames =
      conversationKind === 'LEAGUE'
        ? await loadMentionNames(tx, leagueId, [record.content])
        : undefined;
    const message = toSocialMessage(record, userId, mentionNames);
    await enqueueSocialEvent(
      tx,
      access,
      'CHAT',
      'social:moderation',
      'message',
      record.id,
      message,
      existing.conversationId
    );
    return message;
  });
}

export async function deleteSocialMessage(
  leagueId: string,
  userId: string,
  messageId: string,
  moderationReason?: string
): Promise<SocialMessage> {
  const access = await requireLeagueSocialAccess(leagueId, userId);
  return prisma.$transaction((tx) =>
    removeSocialMessage(tx, access, messageId, { reason: moderationReason })
  );
}

/** Removes a message inside the caller's transaction; see `RemovalOptions`. */
export async function removeSocialMessage(
  tx: Transaction,
  access: LeagueSocialAccess,
  messageId: string,
  options: RemovalOptions
): Promise<SocialMessage> {
  const { leagueId, userId } = access;
  const existing = await tx.socialMessage.findFirst({
    where: { id: messageId, leagueId, seasonId: access.seasonId },
    include: socialMessageInclude,
  });
  if (!existing) throw new SocialError('NOT_FOUND', 'Message not found');
  const isAuthor = existing.authorUserId === userId;
  let isPrivate = false;
  if (isAuthor) {
    await requireMessageConversationAccess(tx, existing.conversationId, userId, 'write');
  } else if (
    !options.fromReport &&
    (await messageConversationKind(tx, existing.conversationId)) !== 'LEAGUE'
  ) {
    isPrivate = true;
    // Anyone but the author reaches a DM or group message only as a commissioner acting on an
    // open report about it.
    if (!access.canManage || !(await hasOpenMessageReport(tx, access, messageId))) {
      // NOT_FOUND to anyone outside the conversation; a coach in it can read the message, so they
      // are told why they cannot remove it.
      await requireMessageConversationAccess(tx, existing.conversationId, userId, 'read');
      throw new SocialError(
        'FORBIDDEN',
        access.canManage
          ? 'You can remove this message only after someone reports it'
          : 'You cannot remove this message'
      );
    }
  } else if (!access.canManage) {
    throw new SocialError('FORBIDDEN', 'You cannot remove this message');
  }
  if (existing.deletedAt) {
    if (options.fromReport) throw alreadyRemoved();
    return toSocialMessage(existing, userId);
  }
  const closed = await closeReportsOnRemoval(tx, access, 'message', messageId, isAuthor, options);
  if (isPrivate && closed === 0) {
    // Another commissioner closed the report since the check above, and with it the right to act.
    throw new SocialError('CONFLICT', 'Another commissioner has already handled this report');
  }

  const removedAt = new Date();
  const record = await tx.socialMessage.update({
    where: { id: messageId },
    data: {
      deletedAt: removedAt,
      moderationStatus: 'REMOVED',
    },
    include: socialMessageInclude,
  });
  await tx.leagueNotification.deleteMany({ where: { messageId } });
  await retainModerationRecord(tx, access, {
    contentType: 'message',
    contentId: messageId,
    action: isAuthor ? 'SELF_DELETE' : 'REMOVE',
    reason: options.reason,
    targetUserId: existing.authorUserId,
    targetMemberId: existing.authorMemberId,
    retainedContent: { content: existing.content, giphyId: existing.giphyId },
  });
  const message = toSocialMessage(record, userId);
  await enqueueSocialEvent(
    tx,
    access,
    'CHAT',
    'social:moderation',
    'message',
    record.id,
    message,
    existing.conversationId
  );
  return message;
}

export async function createSocialPost(
  leagueId: string,
  userId: string,
  input: unknown
): Promise<SocialPost> {
  const parsed = createPostSchema.safeParse(input);
  if (!parsed.success) {
    throw new SocialError('VALIDATION', 'Post is invalid', parsed.error.flatten());
  }
  requireAllowedWording('post', [parsed.data.title, parsed.data.body]);
  const access = await requireLeagueSocialAccess(leagueId, userId);
  requireSocialPublishingAccess(access);
  if (parsed.data.isAnnouncement) requireSocialManager(access);

  const post = await executeIdempotentCommand(
    access,
    parsed.data.idempotencyKey,
    'CREATE_POST',
    parsed.data,
    async (tx) => {
      const category = await tx.socialBoardCategory.findFirst({
        where: {
          id: parsed.data.categoryId,
          leagueId,
          seasonId: access.seasonId,
          archivedAt: null,
        },
        select: { id: true, slug: true },
      });
      if (!category) throw new SocialError('VALIDATION', 'Board category is invalid');
      if (parsed.data.isAnnouncement && category.slug !== 'announcements') {
        throw new SocialError('VALIDATION', 'Announcements must use the Announcements category');
      }

      const now = new Date();
      const record = await tx.socialPost.create({
        data: {
          leagueId,
          seasonId: access.seasonId,
          categoryId: category.id,
          authorUserId: userId,
          authorMemberId: access.memberId,
          title: parsed.data.title,
          body: parsed.data.body,
          isAnnouncement: parsed.data.isAnnouncement,
          isPinned: parsed.data.isAnnouncement,
          pinnedAt: parsed.data.isAnnouncement ? now : null,
          latestActivityAt: now,
        },
        include: socialPostInclude,
      });
      const post = toSocialPost(record, userId);
      await enqueueSocialEvent(tx, access, 'BOARD', 'social:post', 'post', record.id, post);
      await notifyMembersOfPost(tx, access, {
        id: record.id,
        kind: postNotificationKind({
          isAnnouncement: parsed.data.isAnnouncement,
          categorySlug: category.slug,
        }),
      });
      return { resultType: 'post', resultId: record.id, value: post };
    }
  );
  if (post.isAnnouncement) await sendPushesNow([announcementPushKey(post.id)]);
  return post;
}

export async function editSocialPost(
  leagueId: string,
  userId: string,
  postId: string,
  input: unknown
): Promise<SocialPost> {
  const parsed = editPostSchema.safeParse(input);
  if (!parsed.success || Object.keys(parsed.data).length === 0) {
    throw new SocialError(
      'VALIDATION',
      'Post update is invalid',
      parsed.success ? undefined : parsed.error.flatten()
    );
  }
  requireAllowedWording('edit', parsed.data);
  const access = await requireLeagueSocialAccess(leagueId, userId);
  requireSocialPublishingAccess(access);

  return prisma.$transaction(async (tx) => {
    const existing = await tx.socialPost.findFirst({
      where: { id: postId, leagueId, seasonId: access.seasonId },
      select: {
        authorUserId: true,
        deletedAt: true,
        isPinned: true,
        isLocked: true,
      },
    });
    if (!existing) throw new SocialError('NOT_FOUND', 'Discussion not found');
    const changesContent = parsed.data.title !== undefined || parsed.data.body !== undefined;
    const changesModeration =
      parsed.data.isPinned !== undefined || parsed.data.isLocked !== undefined;
    if (changesContent && existing.authorUserId !== userId && !access.canManage) {
      throw new SocialError('FORBIDDEN', 'You cannot edit this discussion');
    }
    if (changesModeration) requireSocialManager(access);
    if (existing.deletedAt && changesContent) {
      throw new SocialError('CONFLICT', 'Removed discussions cannot be edited');
    }

    const now = new Date();
    const record = await tx.socialPost.update({
      where: { id: postId },
      data: {
        ...(parsed.data.title !== undefined ? { title: parsed.data.title } : {}),
        ...(parsed.data.body !== undefined ? { body: parsed.data.body } : {}),
        ...(changesContent ? { editedAt: now } : {}),
        ...(parsed.data.isPinned !== undefined
          ? {
              isPinned: parsed.data.isPinned,
              pinnedAt: parsed.data.isPinned ? now : null,
            }
          : {}),
        ...(parsed.data.isLocked !== undefined
          ? {
              isLocked: parsed.data.isLocked,
              lockedAt: parsed.data.isLocked ? now : null,
            }
          : {}),
      },
      include: socialPostInclude,
    });
    const post = toSocialPost(record, userId);
    await enqueueSocialEvent(
      tx,
      access,
      'BOARD',
      changesModeration ? 'social:moderation' : 'social:post',
      'post',
      record.id,
      post
    );
    return post;
  });
}

export async function deleteSocialPost(
  leagueId: string,
  userId: string,
  postId: string,
  moderationReason?: string
): Promise<SocialPost> {
  const access = await requireLeagueSocialAccess(leagueId, userId);
  return prisma.$transaction((tx) =>
    removeSocialPost(tx, access, postId, { reason: moderationReason })
  );
}

/** Removes a discussion inside the caller's transaction; see `RemovalOptions`. */
export async function removeSocialPost(
  tx: Transaction,
  access: LeagueSocialAccess,
  postId: string,
  options: RemovalOptions
): Promise<SocialPost> {
  const { leagueId, userId } = access;
  const existing = await tx.socialPost.findFirst({
    where: { id: postId, leagueId, seasonId: access.seasonId },
    include: socialPostInclude,
  });
  if (!existing) throw new SocialError('NOT_FOUND', 'Discussion not found');
  const isAuthor = existing.authorUserId === userId;
  if (!isAuthor && !access.canManage) {
    throw new SocialError('FORBIDDEN', 'You cannot remove this discussion');
  }
  if (existing.deletedAt) {
    if (options.fromReport) throw alreadyRemoved();
    return toSocialPost(existing, userId);
  }
  await closeReportsOnRemoval(tx, access, 'post', postId, isAuthor, options);

  const record = await tx.socialPost.update({
    where: { id: postId },
    data: {
      deletedAt: new Date(),
      moderationStatus: 'REMOVED',
      isPinned: false,
      pinnedAt: null,
    },
    include: socialPostInclude,
  });
  await tx.leagueNotification.deleteMany({
    where: { OR: [{ postId }, { reply: { postId } }] },
  });
  await retainModerationRecord(tx, access, {
    contentType: 'post',
    contentId: postId,
    action: isAuthor ? 'SELF_DELETE' : 'REMOVE',
    reason: options.reason,
    targetUserId: existing.authorUserId,
    targetMemberId: existing.authorMemberId,
    retainedContent: { title: existing.title, body: existing.body },
  });
  const post = toSocialPost(record, userId);
  await enqueueSocialEvent(tx, access, 'BOARD', 'social:moderation', 'post', record.id, post);
  return post;
}

export async function createSocialReply(
  leagueId: string,
  userId: string,
  postId: string,
  input: unknown
): Promise<SocialReply> {
  const parsed = createReplySchema.safeParse(input);
  if (!parsed.success) {
    throw new SocialError('VALIDATION', 'Reply is invalid', parsed.error.flatten());
  }
  requireAllowedWording('reply', parsed.data.body);
  const access = await requireLeagueSocialAccess(leagueId, userId);
  requireSocialPublishingAccess(access);

  const reply = await executeIdempotentCommand(
    access,
    parsed.data.idempotencyKey,
    'CREATE_REPLY',
    { postId, ...parsed.data },
    async (tx) => {
      const post = await tx.socialPost.findFirst({
        where: { id: postId, leagueId, seasonId: access.seasonId },
        select: { id: true, isLocked: true, deletedAt: true, authorMemberId: true },
      });
      if (!post) throw new SocialError('NOT_FOUND', 'Discussion not found');
      if (post.isLocked || post.deletedAt) {
        throw new SocialError('CONFLICT', 'This discussion is locked');
      }

      const now = new Date();
      const record = await tx.socialReply.create({
        data: {
          leagueId,
          seasonId: access.seasonId,
          postId,
          authorUserId: userId,
          authorMemberId: access.memberId,
          body: parsed.data.body,
        },
        include: socialReplyInclude,
      });
      await tx.socialPost.update({
        where: { id: postId },
        data: {
          replyCount: { increment: 1 },
          latestActivityAt: now,
        },
      });
      const reply = toSocialReply(record, userId);
      await enqueueSocialEvent(tx, access, 'BOARD', 'social:reply', 'reply', record.id, reply);
      await notifyPostAuthorOfReply(tx, access, {
        id: record.id,
        postId,
        postAuthorMemberId: post.authorMemberId,
      });
      return { resultType: 'reply', resultId: record.id, value: reply };
    }
  );
  await sendPushesNow([replyPushKey(reply.id)]);
  return reply;
}

export async function editSocialReply(
  leagueId: string,
  userId: string,
  replyId: string,
  input: unknown
): Promise<SocialReply> {
  const parsed = editReplySchema.safeParse(input);
  if (!parsed.success) {
    throw new SocialError('VALIDATION', 'Reply is invalid', parsed.error.flatten());
  }
  requireAllowedWording('edit', parsed.data);
  const access = await requireLeagueSocialAccess(leagueId, userId);
  requireSocialPublishingAccess(access);

  return prisma.$transaction(async (tx) => {
    const existing = await tx.socialReply.findFirst({
      where: { id: replyId, leagueId, seasonId: access.seasonId },
      select: { authorUserId: true, deletedAt: true },
    });
    if (!existing) throw new SocialError('NOT_FOUND', 'Reply not found');
    if (existing.authorUserId !== userId) {
      throw new SocialError('FORBIDDEN', 'You can only edit your own replies');
    }
    if (existing.deletedAt) throw new SocialError('CONFLICT', 'Removed replies cannot be edited');

    const record = await tx.socialReply.update({
      where: { id: replyId },
      data: { body: parsed.data.body, editedAt: new Date() },
      include: socialReplyInclude,
    });
    const reply = toSocialReply(record, userId);
    await enqueueSocialEvent(tx, access, 'BOARD', 'social:moderation', 'reply', record.id, reply);
    return reply;
  });
}

export async function deleteSocialReply(
  leagueId: string,
  userId: string,
  replyId: string,
  moderationReason?: string
): Promise<SocialReply> {
  const access = await requireLeagueSocialAccess(leagueId, userId);
  return prisma.$transaction((tx) =>
    removeSocialReply(tx, access, replyId, { reason: moderationReason })
  );
}

/** Removes a reply inside the caller's transaction; see `RemovalOptions`. */
export async function removeSocialReply(
  tx: Transaction,
  access: LeagueSocialAccess,
  replyId: string,
  options: RemovalOptions
): Promise<SocialReply> {
  const { leagueId, userId } = access;
  const existing = await tx.socialReply.findFirst({
    where: { id: replyId, leagueId, seasonId: access.seasonId },
    include: socialReplyInclude,
  });
  if (!existing) throw new SocialError('NOT_FOUND', 'Reply not found');
  const isAuthor = existing.authorUserId === userId;
  if (!isAuthor && !access.canManage) {
    throw new SocialError('FORBIDDEN', 'You cannot remove this reply');
  }
  if (existing.deletedAt) {
    if (options.fromReport) throw alreadyRemoved();
    return toSocialReply(existing, userId);
  }
  await closeReportsOnRemoval(tx, access, 'reply', replyId, isAuthor, options);

  const record = await tx.socialReply.update({
    where: { id: replyId },
    data: { deletedAt: new Date(), moderationStatus: 'REMOVED' },
    include: socialReplyInclude,
  });
  await tx.leagueNotification.deleteMany({ where: { replyId } });
  await retainModerationRecord(tx, access, {
    contentType: 'reply',
    contentId: replyId,
    action: isAuthor ? 'SELF_DELETE' : 'REMOVE',
    reason: options.reason,
    targetUserId: existing.authorUserId,
    targetMemberId: existing.authorMemberId,
    retainedContent: { body: existing.body },
  });
  const reply = toSocialReply(record, userId);
  await enqueueSocialEvent(tx, access, 'BOARD', 'social:moderation', 'reply', record.id, reply);
  return reply;
}

export async function markSocialChannelRead(
  leagueId: string,
  userId: string,
  input: unknown
): Promise<{ channel: 'chat' | 'board' | 'activity'; sequence: number }> {
  const parsed = markReadSchema.safeParse(input);
  if (!parsed.success) {
    throw new SocialError('VALIDATION', 'Read state is invalid', parsed.error.flatten());
  }
  const access = await requireLeagueSocialAccess(leagueId, userId);
  const channel: SocialChannel =
    parsed.data.channel === 'chat'
      ? 'CHAT'
      : parsed.data.channel === 'board'
        ? 'BOARD'
        : 'ACTIVITY';

  return prisma.$transaction(async (tx) => {
    const requestedSequence =
      parsed.data.sequence ??
      (
        await tx.socialOutboxEvent.findFirst({
          where: {
            leagueId,
            seasonId: access.seasonId,
            channel,
            eventType: { not: 'social:read-state' },
            // The channel read position is league chat's; DMs and groups keep their own.
            ...(channel === 'CHAT' ? LEAGUE_CHAT_EVENTS : {}),
          },
          orderBy: { sequence: 'desc' },
          select: { sequence: true },
        })
      )?.sequence ??
      0;

    if (requestedSequence > 0) {
      const event = await tx.socialOutboxEvent.findFirst({
        where: {
          sequence: requestedSequence,
          leagueId,
          seasonId: access.seasonId,
          channel,
          eventType: { not: 'social:read-state' },
          ...(channel === 'CHAT' ? LEAGUE_CHAT_EVENTS : {}),
        },
        select: { sequence: true },
      });
      if (!event) throw new SocialError('VALIDATION', 'Read sequence is invalid');
    }

    const existing = await tx.socialReadState.findUnique({
      where: {
        seasonId_userId_channel: {
          seasonId: access.seasonId,
          userId,
          channel,
        },
      },
      select: { id: true, lastReadSequence: true },
    });
    const sequence = Math.max(existing?.lastReadSequence ?? 0, requestedSequence);
    await tx.socialReadState.upsert({
      where: {
        seasonId_userId_channel: {
          seasonId: access.seasonId,
          userId,
          channel,
        },
      },
      update: {
        lastReadSequence: sequence,
        lastReadAt: new Date(),
        memberId: access.memberId,
      },
      create: {
        leagueId,
        seasonId: access.seasonId,
        userId,
        memberId: access.memberId,
        channel,
        lastReadSequence: sequence,
        lastReadAt: new Date(),
      },
    });
    await enqueueSocialEvent(
      tx,
      access,
      channel,
      'social:read-state',
      'read-state',
      `${access.memberId}:${parsed.data.channel}`,
      {
        userId,
        channel: parsed.data.channel,
        sequence,
      }
    );
    return { channel: parsed.data.channel, sequence };
  });
}

export async function reportSocialContent(
  leagueId: string,
  userId: string,
  input: unknown
): Promise<{ id: string; status: string }> {
  const parsed = reportContentSchema.safeParse(input);
  if (!parsed.success) {
    throw new SocialError('VALIDATION', 'Report is invalid', parsed.error.flatten());
  }
  const access = await requireLeagueSocialAccess(leagueId, userId);

  const report = await prisma.$transaction(async (tx) => {
    const content = await findSocialContentAuthor(
      tx,
      access,
      parsed.data.contentType,
      parsed.data.contentId
    );
    if (parsed.data.contentType === 'member' && content.authorUserId === userId) {
      throw new SocialError('VALIDATION', 'You cannot report yourself');
    }
    const openReport = await tx.socialReport.findFirst({
      where: {
        leagueId,
        seasonId: access.seasonId,
        reporterUserId: userId,
        contentType: parsed.data.contentType,
        contentId: parsed.data.contentId,
        status: 'OPEN',
      },
      orderBy: { createdAt: 'asc' },
      select: { id: true, status: true },
    });
    // Reporting the same content twice keeps the first open report.
    if (openReport) return openReport;
    return tx.socialReport.create({
      data: {
        leagueId,
        seasonId: access.seasonId,
        reporterUserId: userId,
        reporterMemberId: access.memberId,
        authorUserId: content.authorUserId,
        authorMemberId: content.authorMemberId,
        conversationId: content.conversationId,
        // What the reporter saw, kept even if the author edits or deletes it afterwards.
        retainedContentJson: content.retainedContent,
        contentType: parsed.data.contentType,
        contentId: parsed.data.contentId,
        reason: parsed.data.reason,
        details: parsed.data.details,
      },
      select: { id: true, status: true },
    });
  });
  // After the commit: a report stands whether or not Statly's own copy of it can be queued.
  await queueModerationReportEmail(report.id);
  return report;
}

export async function updateSocialPreferences(leagueId: string, userId: string, input: unknown) {
  const parsed = socialPreferencesSchema.safeParse(input);
  if (!parsed.success) {
    throw new SocialError('VALIDATION', 'Social notification preferences are invalid');
  }
  const access = await requireLeagueSocialAccess(leagueId, userId);
  const member = await prisma.leagueMember.findFirst({
    where: { id: access.memberId, leagueId, isActive: true },
    select: { id: true, notificationSettingsJson: true },
  });
  if (!member) throw new SocialError('FORBIDDEN', 'Active league membership is required');

  const stored = member.notificationSettingsJson;
  const existing = stored && typeof stored === 'object' && !Array.isArray(stored) ? stored : {};
  await prisma.leagueMember.update({
    where: { id: member.id },
    data: {
      notificationSettingsJson: {
        ...existing,
        social: parsed.data,
      },
    },
  });
  return parsed.data;
}

export async function acceptSocialStandards(
  leagueId: string,
  userId: string
): Promise<{ acceptedAt: string }> {
  const access = await requireLeagueSocialAccess(leagueId, userId);
  const acceptedAt = new Date();
  const updated = await prisma.leagueMember.updateMany({
    where: {
      id: access.memberId,
      leagueId,
      userId,
      isActive: true,
    },
    data: { socialStandardsAcceptedAt: acceptedAt },
  });
  if (updated.count !== 1) {
    throw new SocialError('FORBIDDEN', 'Active league membership is required');
  }
  return { acceptedAt: acceptedAt.toISOString() };
}

export async function moderateSocialContent(
  leagueId: string,
  userId: string,
  input: unknown
): Promise<unknown> {
  const parsed = moderationActionSchema.safeParse(input);
  if (!parsed.success) {
    throw new SocialError('VALIDATION', 'Moderation action is invalid', parsed.error.flatten());
  }
  const access = await requireLeagueSocialAccess(leagueId, userId);
  requireSocialManager(access);

  if (parsed.data.action === 'mute' || parsed.data.action === 'unmute') {
    return moderateSocialMute(access, parsed.data);
  }
  const contentAction = parsed.data;

  // Each delete finds the content and checks access itself; a DM or group message needs a report.
  if (contentAction.action === 'remove') {
    if (contentAction.contentType === 'message') {
      return deleteSocialMessage(leagueId, userId, contentAction.contentId, contentAction.reason);
    }
    if (contentAction.contentType === 'post') {
      return deleteSocialPost(leagueId, userId, contentAction.contentId, contentAction.reason);
    }
    return deleteSocialReply(leagueId, userId, contentAction.contentId, contentAction.reason);
  }
  const content = await findSocialContentAuthor(
    prisma,
    access,
    contentAction.contentType,
    contentAction.contentId
  );
  // Restoring is a league chat (and board) action; a DM's or group's message is not restored here.
  if (content.privateConversation) throw new SocialError('NOT_FOUND', 'Message not found');

  return prisma.$transaction(async (tx) => {
    const now = new Date();
    let conversationId: string | null = null;
    if (contentAction.contentType === 'message') {
      ({ conversationId } = await tx.socialMessage.update({
        where: { id: contentAction.contentId },
        data: { deletedAt: null, moderationStatus: 'ACTIVE' },
        select: { conversationId: true },
      }));
    } else if (contentAction.contentType === 'post') {
      await tx.socialPost.update({
        where: { id: contentAction.contentId },
        data: { deletedAt: null, moderationStatus: 'ACTIVE' },
      });
    } else {
      await tx.socialReply.update({
        where: { id: contentAction.contentId },
        data: { deletedAt: null, moderationStatus: 'ACTIVE' },
      });
    }
    await retainModerationRecord(tx, access, {
      contentType: contentAction.contentType,
      contentId: contentAction.contentId,
      action: 'RESTORE',
      reason: contentAction.reason,
      targetUserId: content.authorUserId,
      targetMemberId: content.authorMemberId,
    });
    await enqueueSocialEvent(
      tx,
      access,
      contentAction.contentType === 'message' ? 'CHAT' : 'BOARD',
      'social:moderation',
      contentAction.contentType,
      contentAction.contentId,
      {
        contentType: contentAction.contentType,
        contentId: contentAction.contentId,
        action: 'restore',
        occurredAt: now.toISOString(),
      },
      conversationId
    );
    return {
      contentType: contentAction.contentType,
      contentId: contentAction.contentId,
      action: 'restore',
    };
  });
}

async function moderateSocialMute(
  access: LeagueSocialAccess,
  action:
    | { action: 'mute'; userId: string; until: string; reason: string }
    | { action: 'unmute'; userId: string; reason: string }
): Promise<Record<string, unknown>> {
  if (action.userId === access.userId) {
    throw new SocialError('VALIDATION', 'Commissioners cannot mute themselves');
  }
  // The mute and its event commit together: the event is how the muted member's open screens learn
  // they can no longer send, without a refresh. It names nobody; the league only reloads.
  return prisma.$transaction(async (tx) => {
    const target = await tx.leagueMember.findFirst({
      where: {
        leagueId: access.leagueId,
        userId: action.userId,
        isActive: true,
        status: 'ACTIVE',
      },
      select: { id: true },
    });
    if (!target) throw new SocialError('NOT_FOUND', 'Active league member not found');

    const now = new Date();
    if (action.action === 'mute') {
      const until = new Date(action.until);
      if (until <= now) throw new SocialError('VALIDATION', 'Mute expiry must be in the future');
      const mute = await tx.socialMute.create({
        data: {
          leagueId: access.leagueId,
          seasonId: access.seasonId,
          mutedUserId: action.userId,
          mutedMemberId: target.id,
          createdByUserId: access.userId,
          createdByMemberId: access.memberId,
          reason: action.reason,
          expiresAt: until,
        },
        select: { id: true, expiresAt: true },
      });
      await enqueueSocialEvent(tx, access, 'CHAT', 'social:moderation', 'mute', mute.id, {
        action: 'mute',
        occurredAt: now.toISOString(),
      });
      return {
        action: 'mute',
        userId: action.userId,
        muteId: mute.id,
        expiresAt: mute.expiresAt?.toISOString() ?? null,
      };
    }

    await tx.socialMute.updateMany({
      where: {
        leagueId: access.leagueId,
        seasonId: access.seasonId,
        mutedUserId: action.userId,
        revokedAt: null,
      },
      data: {
        revokedAt: now,
        revokedByUserId: access.userId,
      },
    });
    await enqueueSocialEvent(tx, access, 'CHAT', 'social:moderation', 'mute', target.id, {
      action: 'unmute',
      occurredAt: now.toISOString(),
    });
    return { action: 'unmute', userId: action.userId };
  });
}

/** Shared with `socialConversationCommands`, which scopes a DM message's key to its conversation. */
export async function executeIdempotentCommand<T extends Prisma.InputJsonValue>(
  access: LeagueSocialAccess,
  idempotencyKey: string,
  commandType: string,
  request: unknown,
  execute: (tx: Transaction) => Promise<{ resultType: string; resultId: string; value: T }>
): Promise<T> {
  const requestHash = createHash('sha256').update(stableStringify(request)).digest('hex');

  try {
    return await prisma.$transaction(async (tx) => {
      const existing = await tx.socialCommand.findUnique({
        where: {
          leagueId_actorUserId_idempotencyKey: {
            leagueId: access.leagueId,
            actorUserId: access.userId,
            idempotencyKey,
          },
        },
      });
      if (existing) return readIdempotentResult<T>(existing, commandType, requestHash);

      const command = await tx.socialCommand.create({
        data: {
          leagueId: access.leagueId,
          seasonId: access.seasonId,
          actorUserId: access.userId,
          actorMemberId: access.memberId,
          idempotencyKey,
          commandType,
          requestHash,
        },
      });
      const result = await execute(tx);
      await tx.socialCommand.update({
        where: { id: command.id },
        data: {
          resultType: result.resultType,
          resultId: result.resultId,
          responseJson: result.value,
        },
      });
      return result.value;
    });
  } catch (error) {
    if (!isUniqueConstraintError(error)) throw error;
    const existing = await prisma.socialCommand.findUnique({
      where: {
        leagueId_actorUserId_idempotencyKey: {
          leagueId: access.leagueId,
          actorUserId: access.userId,
          idempotencyKey,
        },
      },
    });
    if (!existing) throw error;
    return readIdempotentResult<T>(existing, commandType, requestHash);
  }
}

function readIdempotentResult<T>(
  command: {
    commandType: string;
    requestHash: string;
    responseJson: Prisma.JsonValue;
  },
  commandType: string,
  requestHash: string
): T {
  if (command.commandType !== commandType || command.requestHash !== requestHash) {
    throw new SocialError('CONFLICT', 'Idempotency key was already used for another request');
  }
  if (!command.responseJson) {
    throw new SocialError('CONFLICT', 'The original request is still being processed');
  }
  return command.responseJson as T;
}

export async function enqueueSocialEvent(
  tx: Transaction,
  access: LeagueSocialAccess,
  channel: SocialChannel,
  event: SocialRealtimeEnvelope['event'],
  aggregateType: string,
  aggregateId: string,
  payload: SocialMessage | SocialPost | SocialReply | Record<string, Prisma.InputJsonValue>,
  /** The chat conversation; a DM's or group's event reaches only its members. */
  conversationId: string | null = null
): Promise<void> {
  await tx.socialOutboxEvent.create({
    data: {
      leagueId: access.leagueId,
      seasonId: access.seasonId,
      conversationId,
      channel,
      actorUserId: access.userId,
      eventType: event,
      aggregateType,
      aggregateId,
      payloadJson: payload,
    },
  });
}

/**
 * A commissioner removing something answers every open report on it. An author deleting their own
 * leaves the reports open, so deleting is not a way out of a review.
 */
async function closeReportsOnRemoval(
  tx: Transaction,
  access: LeagueSocialAccess,
  contentType: SocialContentType,
  contentId: string,
  isAuthor: boolean,
  options: RemovalOptions
): Promise<number> {
  if (isAuthor || options.fromReport) return 0;
  return closeOpenReports(
    tx,
    access,
    { contentType, contentId },
    { status: 'REMOVED', note: options.reason }
  );
}

function alreadyRemoved(): SocialError {
  return new SocialError('CONFLICT', 'This has already been taken down. You can close the report.');
}

async function retainModerationRecord(
  tx: Transaction,
  access: LeagueSocialAccess,
  input: {
    contentType: SocialContentType;
    contentId: string;
    action: string;
    reason?: string;
    targetUserId?: string | null;
    targetMemberId?: string | null;
    retainedContent?: Prisma.InputJsonValue;
  }
): Promise<void> {
  await tx.socialModerationRecord.create({
    data: {
      leagueId: access.leagueId,
      seasonId: access.seasonId,
      actorUserId: access.userId,
      actorMemberId: access.memberId,
      targetUserId: input.targetUserId,
      targetMemberId: input.targetMemberId,
      contentType: input.contentType,
      contentId: input.contentId,
      action: input.action,
      reason: input.reason,
      retainedContentJson: input.retainedContent,
    },
  });
}

async function findSocialContentAuthor(
  client: Pick<
    Transaction,
    'leagueMember' | 'socialMessage' | 'socialPost' | 'socialReply' | 'socialConversation'
  >,
  access: LeagueSocialAccess,
  contentType: SocialReportContentType,
  contentId: string
): Promise<{
  authorUserId: string | null;
  authorMemberId: string | null;
  conversationId: string | null;
  /** A DM's or group's message, which only its current members reach. */
  privateConversation: boolean;
  retainedContent: Prisma.InputJsonValue;
}> {
  const where = {
    id: contentId,
    leagueId: access.leagueId,
    seasonId: access.seasonId,
  };
  if (contentType === 'message') {
    const record = await client.socialMessage.findFirst({
      where,
      select: {
        authorUserId: true,
        authorMemberId: true,
        conversationId: true,
        content: true,
        giphyId: true,
      },
    });
    if (!record) throw new SocialError('NOT_FOUND', 'Message not found');
    // An outsider must not learn a DM message exists, or take its retained copy through a report.
    const kind = await requireMessageConversationAccess(
      client,
      record.conversationId,
      access.userId,
      'read'
    );
    return {
      authorUserId: record.authorUserId,
      authorMemberId: record.authorMemberId,
      conversationId: record.conversationId,
      privateConversation: kind !== 'LEAGUE',
      retainedContent: { content: record.content, giphyId: record.giphyId },
    };
  }
  if (contentType === 'post') {
    const record = await client.socialPost.findFirst({
      where,
      select: { authorUserId: true, authorMemberId: true, title: true, body: true },
    });
    if (!record) throw new SocialError('NOT_FOUND', 'Discussion not found');
    return {
      authorUserId: record.authorUserId,
      authorMemberId: record.authorMemberId,
      conversationId: null,
      privateConversation: false,
      retainedContent: { title: record.title, body: record.body },
    };
  }
  if (contentType === 'member') {
    const member = await client.leagueMember.findFirst({
      where: { id: contentId, leagueId: access.leagueId },
      select: {
        id: true,
        userId: true,
        teamName: true,
        teamLogoUrl: true,
        user: { select: { displayName: true } },
      },
    });
    if (!member) throw new SocialError('NOT_FOUND', 'Coach not found');
    return {
      authorUserId: member.userId,
      authorMemberId: member.id,
      conversationId: null,
      privateConversation: false,
      retainedContent: {
        content: member.teamName,
        displayName: member.user.displayName,
        teamLogoUrl: member.teamLogoUrl,
      },
    };
  }
  const record = await client.socialReply.findFirst({
    where,
    select: { authorUserId: true, authorMemberId: true, body: true },
  });
  if (!record) throw new SocialError('NOT_FOUND', 'Reply not found');
  return {
    authorUserId: record.authorUserId,
    authorMemberId: record.authorMemberId,
    conversationId: null,
    privateConversation: false,
    retainedContent: { body: record.body },
  };
}

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.entries(value as Record<string, unknown>)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, item]) => `${JSON.stringify(key)}:${stableStringify(item)}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

function isUniqueConstraintError(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}
