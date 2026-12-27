// No 'server-only' here: the Socket.IO server imports this module outside Next.js.
import type { Prisma, SocialConversationKind } from '@prisma/client';

import { isBlockedBetween } from './socialBlocks';
import { SocialError } from './socialErrors';

/** `uniqueKey` of a season's league chat; a DM's is `dm:<memberId>:<memberId>`, a group has none. */
export const LEAGUE_CONVERSATION_KEY = 'league';

/** A DM's `uniqueKey`: both coaches' league member ids, sorted, so either coach finds the same DM. */
export function directConversationKey(memberId: string, otherMemberId: string): string {
  return `dm:${[memberId, otherMemberId].sort().join(':')}`;
}

/**
 * League chat rows: messages and events in the league conversation, plus those written before
 * conversations existed (null). Never a DM's or a group's.
 */
export const LEAGUE_CHAT_MESSAGES: Prisma.SocialMessageWhereInput = {
  OR: [{ conversationId: null }, { conversation: { is: { kind: 'LEAGUE' } } }],
};
export const LEAGUE_CHAT_EVENTS: Prisma.SocialOutboxEventWhereInput = {
  OR: [{ conversationId: null }, { conversation: { is: { kind: 'LEAGUE' } } }],
};

/**
 * The season's league chat conversation, created on first use. Concurrent first messages insert
 * once: the losing insert does nothing and the read after it sees the winner's row.
 */
export async function ensureLeagueConversation(
  tx: Prisma.TransactionClient,
  scope: { leagueId: string; seasonId: string }
): Promise<string> {
  await tx.socialConversation.createMany({
    data: [
      {
        leagueId: scope.leagueId,
        seasonId: scope.seasonId,
        kind: 'LEAGUE',
        uniqueKey: LEAGUE_CONVERSATION_KEY,
      },
    ],
    skipDuplicates: true,
  });
  const conversation = await tx.socialConversation.findUniqueOrThrow({
    where: {
      seasonId_uniqueKey: { seasonId: scope.seasonId, uniqueKey: LEAGUE_CONVERSATION_KEY },
    },
    select: { id: true },
  });
  return conversation.id;
}

/**
 * Who may receive an event of this conversation: `null` for everyone in the league season (league
 * chat, or no conversation), otherwise the user ids of the DM's or group's current members.
 */
export async function privateConversationAudience(
  client: Pick<Prisma.TransactionClient, 'socialConversation'>,
  conversationId: string | null | undefined
): Promise<Set<string> | null> {
  if (!conversationId) return null;
  const conversation = await client.socialConversation.findUnique({
    where: { id: conversationId },
    select: {
      kind: true,
      members: { where: { leftAt: null }, select: { userId: true } },
    },
  });
  // A conversation that no longer exists has no audience: deliver to nobody, never the league.
  if (!conversation) return new Set();
  if (conversation.kind === 'LEAGUE') return null;
  return new Set(conversation.members.map((member) => member.userId));
}

/**
 * Whether this coach may act on a chat message found by its id. League chat (or no conversation) is
 * open to every coach in the league. A DM's or group's message exists only for its current members:
 * anyone else gets NOT_FOUND, never a hint that it is there. `write` (an edit, or the author's own
 * delete) also refuses a DM whose other coach has left the league; it stays readable, read-only.
 */
export async function requireMessageConversationAccess(
  client: Pick<Prisma.TransactionClient, 'socialConversation'>,
  conversationId: string | null,
  userId: string,
  mode: 'read' | 'write'
): Promise<SocialConversationKind> {
  if (!conversationId) return 'LEAGUE';
  const conversation = await client.socialConversation.findUnique({
    where: { id: conversationId },
    select: {
      kind: true,
      members: { select: { userId: true, leftAt: true, member: { select: { isActive: true } } } },
    },
  });
  if (!conversation) throw new SocialError('NOT_FOUND', 'Message not found');
  if (conversation.kind === 'LEAGUE') return 'LEAGUE';
  const isCurrentMember = conversation.members.some(
    (member) => member.userId === userId && member.leftAt === null
  );
  if (!isCurrentMember) throw new SocialError('NOT_FOUND', 'Message not found');
  if (mode === 'write' && conversation.kind === 'DM') {
    const other = conversation.members.find((member) => member.userId !== userId);
    if (!other?.member.isActive) {
      throw new SocialError('FORBIDDEN', 'This coach has left the league');
    }
  }
  return conversation.kind;
}

/** The same words whoever blocked whom, so a blocked coach is never told they were blocked. */
export function directMessageRefused(): SocialError {
  return new SocialError('FORBIDDEN', 'You cannot message this coach.');
}

/** Refuses new writing in a DM once either of its coaches has blocked the other. */
export async function requireUnblockedDirectMessage(
  client: Pick<Prisma.TransactionClient, 'socialConversationMember' | 'socialBlock'>,
  conversationId: string,
  userId: string
): Promise<void> {
  const other = await client.socialConversationMember.findFirst({
    where: { conversationId, userId: { not: userId } },
    select: { userId: true },
  });
  if (other && (await isBlockedBetween(userId, other.userId, client))) throw directMessageRefused();
}

/** The kind of a message's conversation, with no access check; a message with none is league chat. */
export async function messageConversationKind(
  client: Pick<Prisma.TransactionClient, 'socialConversation'>,
  conversationId: string | null
): Promise<SocialConversationKind> {
  if (!conversationId) return 'LEAGUE';
  const conversation = await client.socialConversation.findUnique({
    where: { id: conversationId },
    select: { kind: true },
  });
  if (!conversation) throw new SocialError('NOT_FOUND', 'Message not found');
  return conversation.kind;
}

/**
 * Whether a chat message has an open report. A commissioner who is not in a DM or group sees its
 * messages only through a report, so only an open report lets them remove one.
 */
export async function hasOpenMessageReport(
  client: Pick<Prisma.TransactionClient, 'socialReport'>,
  scope: { leagueId: string; seasonId: string },
  messageId: string
): Promise<boolean> {
  const report = await client.socialReport.findFirst({
    where: {
      leagueId: scope.leagueId,
      seasonId: scope.seasonId,
      contentType: 'message',
      contentId: messageId,
      status: 'OPEN',
    },
    select: { id: true },
  });
  return report !== null;
}
