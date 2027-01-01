import 'server-only';

import { prisma } from '@/lib/prisma';
import type { SocialReactionChange } from '@/types/social';

import { requireLeagueSocialAccess, requireSocialPublishingAccess } from './socialAccess';
import { enqueueSocialEvent } from './socialCommands';
import {
  requireMessageConversationAccess,
  requireUnblockedDirectMessage,
} from './socialConversations';
import { SocialError } from './socialErrors';
import { messageReactionSchema } from './socialValidation';

/**
 * Adds or takes back the coach's own reaction to a chat message. Reacting is writing: it needs what
 * sending a message there would. Asking for what is already so changes nothing and tells nobody.
 */
export async function setSocialMessageReaction(
  leagueId: string,
  userId: string,
  messageId: string,
  input: unknown
): Promise<SocialReactionChange> {
  const parsed = messageReactionSchema.safeParse(input);
  if (!parsed.success) {
    throw new SocialError('VALIDATION', 'Reaction is invalid', parsed.error.flatten());
  }
  const { emoji, reacted } = parsed.data;
  const access = await requireLeagueSocialAccess(leagueId, userId);
  requireSocialPublishingAccess(access);

  return prisma.$transaction(async (tx) => {
    const message = await tx.socialMessage.findFirst({
      where: { id: messageId, leagueId, seasonId: access.seasonId, type: 'MEMBER' },
      select: { conversationId: true, deletedAt: true, moderationStatus: true },
    });
    if (!message) throw new SocialError('NOT_FOUND', 'Message not found');
    const { conversationId } = message;
    const kind = await requireMessageConversationAccess(tx, conversationId, userId, 'write');
    if (kind === 'DM' && conversationId) {
      await requireUnblockedDirectMessage(tx, conversationId, userId);
    }
    if (message.deletedAt || message.moderationStatus === 'REMOVED') {
      throw new SocialError('CONFLICT', 'This message has been removed');
    }

    const own = { messageId, userId, emoji };
    const { count } = reacted
      ? await tx.socialMessageReaction.createMany({
          data: [{ ...own, leagueId, seasonId: access.seasonId, memberId: access.memberId }],
          skipDuplicates: true,
        })
      : await tx.socialMessageReaction.deleteMany({ where: own });
    const { teamName } = await tx.leagueMember.findUniqueOrThrow({
      where: { id: access.memberId },
      select: { teamName: true },
    });
    // `author` is who reacted, so the event never reaches a coach who has blocked them.
    const change: SocialReactionChange = {
      messageId,
      emoji,
      reacted,
      coach: { memberId: access.memberId, teamName },
      author: { userId },
    };
    if (count > 0) {
      await enqueueSocialEvent(
        tx,
        access,
        'CHAT',
        'social:reaction',
        'message',
        messageId,
        change,
        conversationId
      );
    }
    return change;
  });
}
