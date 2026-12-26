import 'server-only';

import type { Prisma, SocialConversationKind } from '@prisma/client';

import { prisma } from '@/lib/prisma';
import type {
  SocialConversationList,
  SocialConversationSummary,
  SocialCursorPage,
  SocialMessage,
} from '@/types/social';

import { requireLeagueSocialAccess, type LeagueSocialAccess } from './socialAccess';
import { listBlockedUserIds, chatNotWrittenBy } from './socialBlocks';
import {
  LEAGUE_CHAT_EVENTS,
  LEAGUE_CHAT_MESSAGES,
  LEAGUE_CONVERSATION_KEY,
  requireMessageConversationAccess,
} from './socialConversations';
import {
  loadMentionNames,
  socialAuthorMemberSelect,
  socialMessageInclude,
  toConversationCoach,
  toSocialMessage,
} from './socialDto';
import { SocialError } from './socialErrors';
import { countUnreadEvents, listSocialMessages, SOCIAL_UNREAD_EVENT_TYPES } from './socialQueries';
import {
  conversationIdParamSchema,
  decodeSocialCursor,
  encodeSocialCursor,
} from './socialValidation';

type ConversationClient = Pick<Prisma.TransactionClient, 'socialConversation'>;
type SeasonScope = Pick<LeagueSocialAccess, 'leagueId' | 'seasonId'>;

/** Read receipts are per coach: never a change to the conversation, never a hint the other read it. */
const NOT_READ_STATE = { eventType: { not: 'social:read-state' } } as const;

export interface SeasonConversation {
  id: string;
  kind: SocialConversationKind;
  uniqueKey: string | null;
}

/**
 * A conversation of the league's active season, by id. Another league's or an earlier season's is
 * NOT_FOUND: conversations reset each season. Who may use it is a separate check.
 */
export async function findSeasonConversation(
  client: ConversationClient,
  scope: SeasonScope,
  conversationId: unknown
): Promise<SeasonConversation> {
  const parsed = conversationIdParamSchema.safeParse(conversationId);
  const conversation = parsed.success
    ? await client.socialConversation.findFirst({
        where: { id: parsed.data, leagueId: scope.leagueId, seasonId: scope.seasonId },
        select: { id: true, kind: true, uniqueKey: true },
      })
    : null;
  if (!conversation) throw new SocialError('NOT_FOUND', 'Conversation not found');
  return conversation;
}

/** `requireMessageConversationAccess` for a conversation reached by its own id. */
export async function requireConversationAccess(
  client: ConversationClient,
  conversationId: string,
  userId: string,
  mode: 'read' | 'write'
): Promise<SocialConversationKind> {
  try {
    return await requireMessageConversationAccess(client, conversationId, userId, mode);
  } catch (error) {
    if (error instanceof SocialError && error.code === 'NOT_FOUND') {
      throw new SocialError('NOT_FOUND', 'Conversation not found');
    }
    throw error;
  }
}

/**
 * League chat, then the coach's DMs this season, newest activity first. DMs the coach hid, and DMs
 * with a coach they have blocked, are left out; unblocking brings the DM back. Each
 * carries its last message, its unread count from the coach's own read position and its newest
 * outbox sequence, so a 10-second poll knows when to reload. A read: it never creates league chat.
 */
export async function listSocialConversations(
  leagueId: string,
  userId: string
): Promise<SocialConversationList> {
  const access = await requireLeagueSocialAccess(leagueId, userId);
  const scope = { leagueId, seasonId: access.seasonId };
  const blockedUserIds = await listBlockedUserIds(userId);

  const [memberships, leagueConversation, leagueReadState, leagueLastMessage, leagueLatest] =
    await Promise.all([
      prisma.socialConversationMember.findMany({
        where: {
          ...scope,
          userId,
          leftAt: null,
          conversation: {
            is: { ...scope, kind: 'DM', members: { none: { userId: { in: blockedUserIds } } } },
          },
        },
        select: {
          conversationId: true,
          lastReadSequence: true,
          conversation: {
            select: {
              members: {
                where: { userId: { not: userId } },
                select: { userId: true, member: { select: socialAuthorMemberSelect } },
              },
              messages: {
                where: { type: 'MEMBER' },
                orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
                take: 1,
                include: socialMessageInclude,
              },
            },
          },
        },
      }),
      prisma.socialConversation.findUnique({
        where: {
          seasonId_uniqueKey: { seasonId: access.seasonId, uniqueKey: LEAGUE_CONVERSATION_KEY },
        },
        select: { id: true },
      }),
      prisma.socialReadState.findFirst({
        where: { ...scope, userId, channel: 'CHAT' },
        select: { lastReadSequence: true },
      }),
      prisma.socialMessage.findFirst({
        where: {
          ...scope,
          type: 'MEMBER',
          AND: [LEAGUE_CHAT_MESSAGES, chatNotWrittenBy(blockedUserIds)],
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        include: socialMessageInclude,
      }),
      prisma.socialOutboxEvent.aggregate({
        where: { ...scope, channel: 'CHAT', ...NOT_READ_STATE, ...LEAGUE_CHAT_EVENTS },
        _max: { sequence: true, createdAt: true },
      }),
    ]);

  const [leagueUnread, latestByConversation, unreadByConversation] = await Promise.all([
    countUnreadEvents({
      ...scope,
      userId,
      blockedUserIds,
      channel: 'CHAT',
      lastReadSequence: leagueReadState?.lastReadSequence ?? 0,
    }),
    latestConversationEvents(
      scope,
      memberships.map((membership) => membership.conversationId)
    ),
    countUnreadByConversation(scope, userId, memberships),
  ]);

  const league: SocialConversationSummary = {
    kind: 'league',
    id: leagueConversation?.id ?? null,
    lastMessage: leagueLastMessage
      ? toSocialMessage(
          leagueLastMessage,
          userId,
          await loadMentionNames(prisma, scope.leagueId, [leagueLastMessage.content])
        )
      : null,
    unread: leagueUnread,
    latestSequence: leagueLatest._max.sequence ?? 0,
    latestActivityAt: leagueLatest._max.createdAt?.toISOString() ?? null,
  };
  const directMessages = memberships
    .map((membership): SocialConversationSummary => {
      const [other] = membership.conversation.members;
      const [lastMessage] = membership.conversation.messages;
      const latest = latestByConversation.get(membership.conversationId);
      return {
        kind: 'dm',
        id: membership.conversationId,
        ...toConversationCoach(other?.member, other?.userId),
        lastMessage: lastMessage ? toSocialMessage(lastMessage, userId) : null,
        unread: unreadByConversation.get(membership.conversationId) ?? 0,
        latestSequence: latest?.sequence ?? 0,
        latestActivityAt: latest?.createdAt.toISOString() ?? null,
      };
    })
    // The outbox sequence only grows, so the highest is the most recent activity.
    .sort((left, right) => right.latestSequence - left.latestSequence);

  const conversations = [league, ...directMessages];
  return {
    ...scope,
    conversations,
    latestSequence: Math.max(...conversations.map((conversation) => conversation.latestSequence)),
  };
}

async function latestConversationEvents(
  scope: SeasonScope,
  conversationIds: string[]
): Promise<Map<string, { sequence: number; createdAt: Date }>> {
  if (conversationIds.length === 0) return new Map();
  const groups = await prisma.socialOutboxEvent.groupBy({
    by: ['conversationId'],
    where: { ...scope, conversationId: { in: conversationIds }, ...NOT_READ_STATE },
    _max: { sequence: true, createdAt: true },
  });
  const latest = new Map<string, { sequence: number; createdAt: Date }>();
  for (const group of groups) {
    if (group.conversationId && group._max.sequence !== null && group._max.createdAt !== null) {
      latest.set(group.conversationId, {
        sequence: group._max.sequence,
        createdAt: group._max.createdAt,
      });
    }
  }
  return latest;
}

/** New messages from others in each conversation after the coach's own read position there. */
async function countUnreadByConversation(
  scope: SeasonScope,
  userId: string,
  memberships: Array<{ conversationId: string; lastReadSequence: number }>
): Promise<Map<string, number>> {
  if (memberships.length === 0) return new Map();
  const groups = await prisma.socialOutboxEvent.groupBy({
    by: ['conversationId'],
    where: {
      ...scope,
      channel: 'CHAT',
      eventType: { in: [...SOCIAL_UNREAD_EVENT_TYPES] },
      AND: [
        { OR: [{ actorUserId: null }, { actorUserId: { not: userId } }] },
        {
          OR: memberships.map((membership) => ({
            conversationId: membership.conversationId,
            sequence: { gt: membership.lastReadSequence },
          })),
        },
      ],
    },
    _count: { _all: true },
  });
  return new Map(
    groups.flatMap((group) =>
      group.conversationId ? [[group.conversationId, group._count._all] as const] : []
    )
  );
}

/**
 * A conversation's messages, newest page first and oldest first within it, like league chat (which
 * this serves too, by its id). A DM is readable only by its current coaches, even after the other
 * coach has left the league.
 */
export async function listConversationMessages(
  leagueId: string,
  userId: string,
  conversationId: unknown,
  options: { cursor?: string | null; limit: number }
): Promise<SocialCursorPage<SocialMessage>> {
  const access = await requireLeagueSocialAccess(leagueId, userId);
  const conversation = await findSeasonConversation(prisma, access, conversationId);
  if (conversation.kind === 'LEAGUE') return listSocialMessages(leagueId, userId, options);
  await requireConversationAccess(prisma, conversation.id, userId, 'read');

  const cursor = decodeSocialCursor(options.cursor ?? null);
  if (options.cursor && !cursor) {
    throw new SocialError('VALIDATION', 'Invalid message cursor');
  }
  const records = await prisma.socialMessage.findMany({
    where: {
      leagueId,
      seasonId: access.seasonId,
      conversationId: conversation.id,
      type: 'MEMBER',
      AND: [chatNotWrittenBy(await listBlockedUserIds(userId))],
      ...(cursor
        ? {
            OR: [
              { createdAt: { lt: new Date(cursor.createdAt) } },
              { createdAt: new Date(cursor.createdAt), id: { lt: cursor.id } },
            ],
          }
        : {}),
    },
    include: socialMessageInclude,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: options.limit + 1,
  });

  const hasMore = records.length > options.limit;
  if (hasMore) records.pop();
  const oldest = records.at(-1);
  return {
    items: records.reverse().map((record) => toSocialMessage(record, userId)),
    nextCursor:
      hasMore && oldest
        ? encodeSocialCursor({ createdAt: oldest.createdAt.toISOString(), id: oldest.id })
        : null,
  };
}
