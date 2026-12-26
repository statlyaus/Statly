import 'server-only';

import { prisma } from '@/lib/prisma';
import type {
  LeagueSocialSummary,
  SocialCursorPage,
  SocialMessage,
  SocialPost,
  SocialPostThread,
  SocialReply,
} from '@/types/social';

import { requireLeagueSocialAccess } from './socialAccess';
import { listBlockedUserIds, chatNotWrittenBy } from './socialBlocks';
import { isActivePrismaMembership } from '../activeMembership';

import {
  loadMentionNames,
  socialMessageInclude,
  socialPostInclude,
  socialReplyInclude,
  toSocialCategory,
  toSocialMessage,
  toSocialPost,
  toSocialReply,
} from './socialDto';
import { markPostNotificationsRead, parseSocialPreferences } from './socialNotifications';
import {
  LEAGUE_CHAT_EVENTS,
  LEAGUE_CHAT_MESSAGES,
  LEAGUE_CONVERSATION_KEY,
} from './socialConversations';
import { SocialError } from './socialErrors';
import { decodeSocialCursor, encodeSocialCursor, type SocialPageCursor } from './socialValidation';

interface ListSocialOptions {
  cursor?: string | null;
  limit: number;
}

interface SocialPostCursor extends SocialPageCursor {
  pinned: boolean;
}

export async function getLeagueSocialSummary(
  leagueId: string,
  userId: string
): Promise<LeagueSocialSummary> {
  const access = await requireLeagueSocialAccess(leagueId, userId);
  const [
    categories,
    readStates,
    latestChat,
    latestBoard,
    latestActivity,
    member,
    leagueConversation,
    leagueMembers,
  ] = await Promise.all([
    prisma.socialBoardCategory.findMany({
      where: {
        leagueId,
        seasonId: access.seasonId,
        archivedAt: null,
      },
      orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
    }),
    prisma.socialReadState.findMany({
      where: {
        leagueId,
        seasonId: access.seasonId,
        userId,
      },
      select: { channel: true, lastReadSequence: true },
    }),
    prisma.socialOutboxEvent.aggregate({
      where: {
        leagueId,
        seasonId: access.seasonId,
        channel: 'CHAT',
        eventType: { not: 'social:read-state' },
        ...LEAGUE_CHAT_EVENTS,
      },
      _max: { sequence: true },
    }),
    prisma.socialOutboxEvent.aggregate({
      where: {
        leagueId,
        seasonId: access.seasonId,
        channel: 'BOARD',
        eventType: { not: 'social:read-state' },
      },
      _max: { sequence: true },
    }),
    prisma.socialOutboxEvent.aggregate({
      where: {
        leagueId,
        seasonId: access.seasonId,
        channel: 'ACTIVITY',
        eventType: { not: 'social:read-state' },
      },
      _max: { sequence: true },
    }),
    prisma.leagueMember.findFirst({
      where: { id: access.memberId, leagueId, isActive: true },
      select: { notificationSettingsJson: true },
    }),
    // A read: the league conversation is created by the first league message, never here.
    prisma.socialConversation.findUnique({
      where: {
        seasonId_uniqueKey: { seasonId: access.seasonId, uniqueKey: LEAGUE_CONVERSATION_KEY },
      },
      select: { id: true },
    }),
    // Who the coach can mention in league chat.
    prisma.leagueMember.findMany({
      where: { leagueId, isActive: true, id: { not: access.memberId } },
      select: { id: true, teamName: true, isActive: true, status: true },
      orderBy: [{ teamName: 'asc' }, { id: 'asc' }],
    }),
  ]);

  const readSequence = new Map(readStates.map((state) => [state.channel, state.lastReadSequence]));
  const blockedUserIds = await listBlockedUserIds(userId);
  const [unreadChat, unreadPrivate, unreadBoard, unreadActivity] = await Promise.all([
    countUnreadEvents({
      leagueId,
      seasonId: access.seasonId,
      userId,
      blockedUserIds,
      channel: 'CHAT',
      lastReadSequence: readSequence.get('CHAT') ?? 0,
    }),
    countUnreadPrivateConversationEvents({
      leagueId,
      seasonId: access.seasonId,
      userId,
      blockedUserIds,
    }),
    countUnreadEvents({
      leagueId,
      seasonId: access.seasonId,
      userId,
      blockedUserIds,
      channel: 'BOARD',
      lastReadSequence: readSequence.get('BOARD') ?? 0,
    }),
    countUnreadEvents({
      leagueId,
      seasonId: access.seasonId,
      userId,
      blockedUserIds,
      channel: 'ACTIVITY',
      lastReadSequence: readSequence.get('ACTIVITY') ?? 0,
    }),
  ]);

  const preferences = parseSocialPreferences(member?.notificationSettingsJson);

  return {
    leagueId,
    seasonId: access.seasonId,
    canManage: access.canManage,
    canPublish: access.canPublish,
    standardsAccepted: access.standardsAccepted,
    mutedUntil: access.mutedUntil?.toISOString() ?? null,
    leagueConversationId: leagueConversation?.id ?? null,
    unread: {
      chat: preferences.chatInApp ? unreadChat : 0,
      conversations: preferences.chatInApp ? unreadPrivate : 0,
      board: unreadBoard,
      activity: preferences.systemActivityInApp ? unreadActivity : 0,
    },
    latestSequence: {
      chat: latestChat._max.sequence ?? 0,
      board: latestBoard._max.sequence ?? 0,
      activity: latestActivity._max.sequence ?? 0,
    },
    preferences,
    categories: categories.map(toSocialCategory),
    memberId: access.memberId,
    mentionableMembers: leagueMembers
      .filter((leagueMember) => isActivePrismaMembership(leagueMember))
      .map((leagueMember) => ({ memberId: leagueMember.id, teamName: leagueMember.teamName })),
  };
}

/**
 * Only new content is unread. Edits, removals, mutes (`social:moderation`) and read receipts sit in
 * the same outbox but are not something a member has yet to read.
 */
export const SOCIAL_UNREAD_EVENT_TYPES = [
  'social:message',
  'social:activity',
  'social:post',
  'social:reply',
] as const;

export async function countUnreadEvents({
  leagueId,
  seasonId,
  userId,
  blockedUserIds,
  channel,
  lastReadSequence,
}: {
  leagueId: string;
  seasonId: string;
  userId: string;
  blockedUserIds: readonly string[];
  channel: 'CHAT' | 'BOARD' | 'ACTIVITY';
  lastReadSequence: number;
}): Promise<number> {
  return prisma.socialOutboxEvent.count({
    where: {
      leagueId,
      seasonId,
      channel,
      sequence: { gt: lastReadSequence },
      eventType: { in: [...SOCIAL_UNREAD_EVENT_TYPES] },
      AND: [
        { OR: [{ actorUserId: null }, { actorUserId: { notIn: [userId, ...blockedUserIds] } }] },
        // The CHAT read position is league chat's; DMs and groups are counted from their own.
        ...(channel === 'CHAT' ? [LEAGUE_CHAT_EVENTS] : []),
      ],
    },
  });
}

/**
 * New messages in the DMs and groups the member is in now, each counted from that conversation's
 * own read position. A muted conversation adds nothing to the chat badge.
 */
async function countUnreadPrivateConversationEvents({
  leagueId,
  seasonId,
  userId,
  blockedUserIds,
}: {
  leagueId: string;
  seasonId: string;
  userId: string;
  blockedUserIds: readonly string[];
}): Promise<number> {
  const memberships = await prisma.socialConversationMember.findMany({
    where: {
      leagueId,
      seasonId,
      userId,
      leftAt: null,
      mutedAt: null,
      conversation: { is: { kind: { in: ['DM', 'GROUP'] } } },
    },
    select: { conversationId: true, lastReadSequence: true },
  });
  if (memberships.length === 0) return 0;
  return prisma.socialOutboxEvent.count({
    where: {
      leagueId,
      seasonId,
      channel: 'CHAT',
      eventType: { in: [...SOCIAL_UNREAD_EVENT_TYPES] },
      AND: [
        { OR: [{ actorUserId: null }, { actorUserId: { notIn: [userId, ...blockedUserIds] } }] },
        {
          OR: memberships.map((membership) => ({
            conversationId: membership.conversationId,
            sequence: { gt: membership.lastReadSequence },
          })),
        },
      ],
    },
  });
}

export async function listSocialMessages(
  leagueId: string,
  userId: string,
  options: ListSocialOptions
): Promise<SocialCursorPage<SocialMessage>> {
  const access = await requireLeagueSocialAccess(leagueId, userId);
  const cursor = decodeSocialCursor(options.cursor ?? null);
  if (options.cursor && !cursor) {
    throw new SocialError('VALIDATION', 'Invalid message cursor');
  }

  const records = await prisma.socialMessage.findMany({
    where: {
      leagueId,
      seasonId: access.seasonId,
      type: 'MEMBER',
      AND: [
        LEAGUE_CHAT_MESSAGES,
        chatNotWrittenBy(await listBlockedUserIds(userId)),
        ...(cursor
          ? [
              {
                OR: [
                  { createdAt: { lt: new Date(cursor.createdAt) } },
                  { createdAt: new Date(cursor.createdAt), id: { lt: cursor.id } },
                ],
              },
            ]
          : []),
      ],
    },
    include: socialMessageInclude,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: options.limit + 1,
  });

  const hasMore = records.length > options.limit;
  if (hasMore) records.pop();
  const oldest = records.at(-1);
  const mentionNames = await loadMentionNames(
    prisma,
    leagueId,
    records.map((record) => record.content)
  );

  return {
    items: records.reverse().map((record) => toSocialMessage(record, userId, mentionNames)),
    nextCursor:
      hasMore && oldest
        ? encodeSocialCursor({
            createdAt: oldest.createdAt.toISOString(),
            id: oldest.id,
          })
        : null,
  };
}

export async function listSocialActivity(
  leagueId: string,
  userId: string,
  options: ListSocialOptions
): Promise<SocialCursorPage<SocialMessage>> {
  const access = await requireLeagueSocialAccess(leagueId, userId);
  const cursor = decodeSocialCursor(options.cursor ?? null);
  if (options.cursor && !cursor) {
    throw new SocialError('VALIDATION', 'Invalid activity cursor');
  }

  const records = await prisma.socialMessage.findMany({
    where: {
      leagueId,
      seasonId: access.seasonId,
      type: 'SYSTEM',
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
    items: records.map((record) => toSocialMessage(record, '')),
    nextCursor:
      hasMore && oldest
        ? encodeSocialCursor({
            createdAt: oldest.createdAt.toISOString(),
            id: oldest.id,
          })
        : null,
  };
}

export async function listSocialPosts(
  leagueId: string,
  userId: string,
  options: ListSocialOptions & {
    categoryId?: string | null;
    sort?: 'latestActivity' | 'createdAt';
  }
): Promise<SocialCursorPage<SocialPost>> {
  const access = await requireLeagueSocialAccess(leagueId, userId);
  const sort = options.sort ?? 'latestActivity';
  const cursor = decodePostCursor(options.cursor ?? null);
  if (options.cursor && !cursor) {
    throw new SocialError('VALIDATION', 'Invalid post cursor');
  }

  const blockedUserIds = await listBlockedUserIds(userId);
  const records = await prisma.socialPost.findMany({
    where: {
      leagueId,
      seasonId: access.seasonId,
      authorUserId: { notIn: blockedUserIds },
      ...(options.categoryId ? { categoryId: options.categoryId } : {}),
      ...(cursor ? postCursorWhere(cursor, sort) : {}),
    },
    include: socialPostInclude,
    orderBy:
      sort === 'createdAt'
        ? [{ isPinned: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }]
        : [{ isPinned: 'desc' }, { latestActivityAt: 'desc' }, { id: 'desc' }],
    take: options.limit + 1,
  });

  const hasMore = records.length > options.limit;
  if (hasMore) records.pop();
  const last = records.at(-1);
  const hiddenReplies = await countHiddenReplies(
    records.map((record) => record.id),
    blockedUserIds
  );

  return {
    items: records.map((record) =>
      withoutHiddenReplies(toSocialPost(record, userId), hiddenReplies)
    ),
    nextCursor:
      hasMore && last
        ? encodePostCursor({
            pinned: last.isPinned,
            createdAt:
              sort === 'createdAt'
                ? last.createdAt.toISOString()
                : last.latestActivityAt.toISOString(),
            id: last.id,
          })
        : null,
  };
}

export async function getSocialPostThread(
  leagueId: string,
  userId: string,
  postId: string,
  options: ListSocialOptions
): Promise<SocialPostThread> {
  const access = await requireLeagueSocialAccess(leagueId, userId);
  const blockedUserIds = await listBlockedUserIds(userId);
  const post = await prisma.socialPost.findFirst({
    where: {
      id: postId,
      leagueId,
      seasonId: access.seasonId,
      authorUserId: { notIn: blockedUserIds },
    },
    include: socialPostInclude,
  });
  if (!post) throw new SocialError('NOT_FOUND', 'Discussion not found');

  await markPostNotificationsRead(access, postId);
  const replies = await listSocialReplies(leagueId, userId, postId, options, access.seasonId);
  const hiddenReplies = await countHiddenReplies([postId], blockedUserIds);
  return {
    post: withoutHiddenReplies(toSocialPost(post, userId), hiddenReplies),
    replies,
  };
}

/** How many replies on each post a blocked coach wrote. The stored `replyCount` counts them all. */
async function countHiddenReplies(
  postIds: string[],
  blockedUserIds: string[]
): Promise<Map<string, number>> {
  if (postIds.length === 0 || blockedUserIds.length === 0) return new Map();
  const groups = await prisma.socialReply.groupBy({
    by: ['postId'],
    where: { postId: { in: postIds }, authorUserId: { in: blockedUserIds } },
    _count: { _all: true },
  });
  return new Map(groups.map((group) => [group.postId, group._count._all]));
}

function withoutHiddenReplies(post: SocialPost, hidden: Map<string, number>): SocialPost {
  return { ...post, replyCount: Math.max(0, post.replyCount - (hidden.get(post.id) ?? 0)) };
}

export async function listSocialReplies(
  leagueId: string,
  userId: string,
  postId: string,
  options: ListSocialOptions,
  knownSeasonId?: string
): Promise<SocialCursorPage<SocialReply>> {
  const seasonId = knownSeasonId ?? (await requireLeagueSocialAccess(leagueId, userId)).seasonId;
  const cursor = decodeSocialCursor(options.cursor ?? null);
  if (options.cursor && !cursor) {
    throw new SocialError('VALIDATION', 'Invalid reply cursor');
  }

  const records = await prisma.socialReply.findMany({
    where: {
      postId,
      leagueId,
      seasonId,
      authorUserId: { notIn: await listBlockedUserIds(userId) },
      ...(cursor
        ? {
            OR: [
              { createdAt: { lt: new Date(cursor.createdAt) } },
              { createdAt: new Date(cursor.createdAt), id: { lt: cursor.id } },
            ],
          }
        : {}),
    },
    include: socialReplyInclude,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: options.limit + 1,
  });

  const hasMore = records.length > options.limit;
  if (hasMore) records.pop();
  const oldest = records.at(-1);

  return {
    items: records.reverse().map((record) => toSocialReply(record, userId)),
    nextCursor:
      hasMore && oldest
        ? encodeSocialCursor({
            createdAt: oldest.createdAt.toISOString(),
            id: oldest.id,
          })
        : null,
  };
}

function postCursorWhere(cursor: SocialPostCursor, sort: 'latestActivity' | 'createdAt') {
  const orderCursor =
    sort === 'createdAt'
      ? [
          { createdAt: { lt: new Date(cursor.createdAt) } },
          { createdAt: new Date(cursor.createdAt), id: { lt: cursor.id } },
        ]
      : [
          { latestActivityAt: { lt: new Date(cursor.createdAt) } },
          { latestActivityAt: new Date(cursor.createdAt), id: { lt: cursor.id } },
        ];
  return {
    OR: cursor.pinned
      ? [
          {
            isPinned: true,
            OR: orderCursor,
          },
          { isPinned: false },
        ]
      : [
          {
            isPinned: false,
            OR: orderCursor,
          },
        ],
  };
}

function encodePostCursor(cursor: SocialPostCursor): string {
  return Buffer.from(JSON.stringify(cursor), 'utf8').toString('base64url');
}

function decodePostCursor(value: string | null): SocialPostCursor | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(Buffer.from(value, 'base64url').toString('utf8')) as Record<
      string,
      unknown
    >;
    if (
      typeof parsed.pinned !== 'boolean' ||
      typeof parsed.createdAt !== 'string' ||
      Number.isNaN(new Date(parsed.createdAt).getTime()) ||
      typeof parsed.id !== 'string' ||
      !parsed.id
    ) {
      return null;
    }
    return {
      pinned: parsed.pinned,
      createdAt: parsed.createdAt,
      id: parsed.id,
    };
  } catch {
    return null;
  }
}
