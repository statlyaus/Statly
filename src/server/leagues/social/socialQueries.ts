import 'server-only';

import { Prisma, type SocialChannel } from '@prisma/client';

import { prisma } from '@/lib/prisma';
import type {
  LeagueSocialSummary,
  SocialCursorPage,
  SocialMessage,
  SocialPost,
  SocialPostThread,
  SocialReply,
} from '@/types/social';

import {
  DEFAULT_BOARD_CATEGORY_SLUGS,
  requireLeagueSocialAccess,
  type LeagueSocialAccess,
} from './socialAccess';
import { listBlockedUserIds, chatNotWrittenBy } from './socialBlocks';
import { isActivePrismaMembership, leagueManagerUserIds } from '../activeMembership';
import { parseSocialPreferences } from '../notificationSettings';

import {
  loadMentionNames,
  socialMessageInclude,
  socialMessagePageInclude,
  socialPostInclude,
  socialReplyInclude,
  toSocialCategory,
  toSocialMessage,
  toSocialPageMessage,
  toSocialPost,
  toSocialReply,
} from './socialDto';
import { markPostNotificationsRead } from './socialNotifications';
import {
  LEAGUE_CHAT_EVENTS,
  LEAGUE_CHAT_MESSAGES,
  LEAGUE_CONVERSATION_KEY,
} from './socialConversations';
import { SocialError } from './socialErrors';
import {
  afterSocialCursor,
  decodeSocialCursor,
  toSocialPage,
  type SocialPageCursor,
} from './socialValidation';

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
  let row = await readSummaryRow(leagueId, userId);
  if (!row) {
    // Not a member, or the season or its default categories are not set up yet. The shared access
    // check decides which: it throws the refusal, or creates what is missing.
    await requireLeagueSocialAccess(leagueId, userId);
    row = await readSummaryRow(leagueId, userId);
  }
  if (!row) throw new SocialError('CONFLICT', 'League chat changed while loading. Try again.');

  const preferences = parseSocialPreferences(row.notificationSettings);
  return {
    leagueId,
    seasonId: row.seasonId,
    canManage: leagueManagerUserIds({
      ownerId: row.ownerId,
      members: [{ ...row, userId }],
    }).includes(userId),
    canPublish: !row.isMuted && row.standardsAccepted,
    standardsAccepted: row.standardsAccepted,
    mutedUntil: row.mutedUntil?.toISOString() ?? null,
    leagueConversationId: row.leagueConversationId,
    unread: {
      chat: preferences.chatInApp ? row.unreadChat : 0,
      conversations: preferences.chatInApp ? row.unreadPrivate : 0,
      board: row.unreadBoard,
      activity: preferences.systemActivityInApp ? row.unreadActivity : 0,
    },
    latestSequence: {
      chat: row.latestChat,
      board: row.latestBoard,
      activity: row.latestActivity,
    },
    preferences,
    categories: row.categories.map(toSocialCategory),
    memberId: row.memberId,
    mentionableMembers: row.otherMembers
      .filter((member) => isActivePrismaMembership(member))
      .map((member) => ({ memberId: member.id, teamName: member.teamName })),
  };
}

interface SummaryRow {
  ownerId: string;
  seasonId: string;
  memberId: string;
  isActive: boolean;
  status: string;
  isCoCommissioner: boolean;
  standardsAccepted: boolean;
  notificationSettings: Prisma.JsonValue;
  defaultCategories: number;
  isMuted: boolean;
  mutedUntil: Date | null;
  leagueConversationId: string | null;
  categories: Parameters<typeof toSocialCategory>[0][];
  otherMembers: { id: string; teamName: string; isActive: boolean; status: string }[];
  latestChat: number;
  latestBoard: number;
  latestActivity: number;
  unreadChat: number;
  unreadPrivate: number;
  unreadBoard: number;
  unreadActivity: number;
}

/**
 * Everything the summary needs, in one statement: every open league page asks for it again on every
 * chat event, so each extra round trip is paid once per open tab. Null unless the user is an active
 * member of a league whose active season and default categories exist, the same conditions
 * `requireLeagueSocialAccess` puts on every other social read.
 */
async function readSummaryRow(leagueId: string, userId: string): Promise<SummaryRow | null> {
  // Prisma sends a Date with a time zone and these columns have none, so convert it explicitly:
  // left alone, the comparison would use the database server's own zone.
  const now = Prisma.sql`(${new Date()}::timestamptz AT TIME ZONE 'UTC')`;
  // Only a CHAT event can belong to a DM or group; those are counted from their own positions.
  const events = (channel: SocialChannel) => Prisma.sql`
    FROM "SocialOutboxEvent" e
    WHERE e."leagueId" = ${leagueId} AND e."seasonId" = me."seasonId"
      AND e."channel" = ${channel}::"SocialChannel"
      ${channel === 'CHAT' ? Prisma.sql`AND (e."conversationId" IS NULL OR e."conversationId" = ANY (me."leagueChatIds"))` : Prisma.empty}`;
  // Highest first on the (league, season, channel, sequence) index: MAX() would read every row.
  const latest = (channel: SocialChannel) => Prisma.sql`COALESCE((
    SELECT e."sequence" ${events(channel)} AND e."eventType" <> 'social:read-state'
    ORDER BY e."sequence" DESC LIMIT 1), 0)`;
  const isUnreadContent = Prisma.sql`
    e."eventType" IN (${Prisma.join([...SOCIAL_UNREAD_EVENT_TYPES])})
    AND (e."actorUserId" IS NULL
      OR (e."actorUserId" <> ${userId} AND e."actorUserId" <> ALL (me."blockedUserIds")))`;
  const unread = (channel: SocialChannel) => Prisma.sql`(
    SELECT COUNT(*)::int ${events(channel)} AND ${isUnreadContent}
      AND e."sequence" > COALESCE((
        SELECT r."lastReadSequence" FROM "SocialReadState" r
        WHERE r."leagueId" = ${leagueId} AND r."seasonId" = me."seasonId"
          AND r."userId" = ${userId} AND r."channel" = ${channel}::"SocialChannel"), 0))`;

  const [row] = await prisma.$queryRaw<SummaryRow[]>`
    WITH "me" AS MATERIALIZED (
      SELECT l."ownerId", s."id" AS "seasonId", m."id" AS "memberId", m."isActive",
        m."status"::text AS "status", m."isCoCommissioner",
        m."socialStandardsAcceptedAt" IS NOT NULL AS "standardsAccepted",
        m."notificationSettingsJson" AS "notificationSettings",
        ARRAY(SELECT b."blockedUserId" FROM "SocialBlock" b WHERE b."blockerUserId" = ${userId})
          AS "blockedUserIds",
        -- Read once: joined to the events, a cached plan looks the conversation up for every row.
        ARRAY(SELECT c."id" FROM "SocialConversation" c
          WHERE c."leagueId" = ${leagueId} AND c."kind" = 'LEAGUE') AS "leagueChatIds"
      FROM "League" l
      JOIN "LeagueSeason" s ON s."id" = l."activeSeasonId" AND s."leagueId" = l."id"
      JOIN "LeagueMember" m ON m."leagueId" = l."id" AND m."userId" = ${userId}
      WHERE l."id" = ${leagueId}
      ORDER BY m."id" LIMIT 1
    ), "mute" AS (
      SELECT x."id", x."expiresAt"
      FROM "SocialMute" x
      JOIN "me" ON x."seasonId" = me."seasonId"
      WHERE x."leagueId" = ${leagueId} AND x."mutedUserId" = ${userId}
        AND x."revokedAt" IS NULL AND x."startsAt" <= ${now}
        AND (x."expiresAt" IS NULL OR x."expiresAt" > ${now})
      ORDER BY x."createdAt" DESC LIMIT 1
    )
    SELECT me."ownerId", me."seasonId", me."memberId", me."isActive", me."status",
      me."isCoCommissioner", me."standardsAccepted", me."notificationSettings",
      (SELECT COUNT(*)::int FROM "SocialBoardCategory" b WHERE b."seasonId" = me."seasonId"
        AND b."slug" IN (${Prisma.join(DEFAULT_BOARD_CATEGORY_SLUGS)})) AS "defaultCategories",
      mute."id" IS NOT NULL AS "isMuted", mute."expiresAt" AS "mutedUntil",
      (SELECT c."id" FROM "SocialConversation" c WHERE c."seasonId" = me."seasonId"
        AND c."uniqueKey" = ${LEAGUE_CONVERSATION_KEY}) AS "leagueConversationId",
      (SELECT COALESCE(json_agg(json_build_object(
          'id', b."id", 'slug', b."slug", 'name', b."name", 'sortOrder', b."sortOrder")
          ORDER BY b."sortOrder", b."id"), '[]')
        FROM "SocialBoardCategory" b WHERE b."leagueId" = ${leagueId}
          AND b."seasonId" = me."seasonId" AND b."archivedAt" IS NULL) AS "categories",
      (SELECT COALESCE(json_agg(json_build_object(
          'id', o."id", 'teamName', o."teamName", 'isActive', o."isActive", 'status', o."status")
          ORDER BY o."teamName", o."id"), '[]')
        FROM "LeagueMember" o WHERE o."leagueId" = ${leagueId}
          AND o."isActive" AND o."id" <> me."memberId") AS "otherMembers",
      ${latest('CHAT')} AS "latestChat",
      ${latest('BOARD')} AS "latestBoard",
      ${latest('ACTIVITY')} AS "latestActivity",
      ${unread('CHAT')} AS "unreadChat",
      ${unread('BOARD')} AS "unreadBoard",
      ${unread('ACTIVITY')} AS "unreadActivity",
      -- DMs and groups the member is in now, each after its own read position; muted ones add nothing.
      -- The membership sets the league and season: repeated on the events, they cost a season scan.
      (SELECT COUNT(*)::int
        FROM "SocialConversationMember" cm
        JOIN "SocialConversation" c ON c."id" = cm."conversationId" AND c."kind" IN ('DM', 'GROUP')
        JOIN "SocialOutboxEvent" e
          ON e."conversationId" = c."id" AND e."sequence" > cm."lastReadSequence"
        WHERE cm."leagueId" = ${leagueId} AND cm."seasonId" = me."seasonId"
          AND cm."userId" = ${userId} AND cm."leftAt" IS NULL AND cm."mutedAt" IS NULL
          AND e."channel" = 'CHAT' AND ${isUnreadContent}) AS "unreadPrivate"
    FROM "me"
    LEFT JOIN "mute" ON TRUE`;

  return row &&
    isActivePrismaMembership(row) &&
    row.defaultCategories === DEFAULT_BOARD_CATEGORY_SLUGS.length
    ? row
    : null;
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

/** Reuses the caller's own access check, but only when it is for this league and this user. */
async function reuseLeagueSocialAccess(
  leagueId: string,
  userId: string,
  checkedAccess?: LeagueSocialAccess
): Promise<LeagueSocialAccess> {
  return checkedAccess?.leagueId === leagueId && checkedAccess.userId === userId
    ? checkedAccess
    : requireLeagueSocialAccess(leagueId, userId);
}

export async function listSocialMessages(
  leagueId: string,
  userId: string,
  options: ListSocialOptions,
  checkedAccess?: LeagueSocialAccess
): Promise<SocialCursorPage<SocialMessage>> {
  const { seasonId } = await reuseLeagueSocialAccess(leagueId, userId, checkedAccess);
  const cursor = decodeSocialCursor(options.cursor ?? null);
  if (options.cursor && !cursor) {
    throw new SocialError('VALIDATION', 'Invalid message cursor');
  }

  const blockedUserIds = await listBlockedUserIds(userId);
  const rows = await prisma.socialMessage.findMany({
    where: {
      leagueId,
      seasonId,
      type: 'MEMBER',
      AND: [
        LEAGUE_CHAT_MESSAGES,
        chatNotWrittenBy(blockedUserIds),
        ...(cursor ? [afterSocialCursor(cursor)] : []),
      ],
    },
    include: socialMessagePageInclude,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: options.limit + 1,
  });

  const { records, nextCursor } = toSocialPage(rows, options.limit);
  const mentionNames = await loadMentionNames(
    prisma,
    leagueId,
    records.map((record) => record.content)
  );

  return {
    items: records
      .reverse()
      .map((record) => toSocialPageMessage(record, userId, blockedUserIds, mentionNames)),
    nextCursor,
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

  const rows = await prisma.socialMessage.findMany({
    where: {
      leagueId,
      seasonId: access.seasonId,
      type: 'SYSTEM',
      ...(cursor ? afterSocialCursor(cursor) : {}),
    },
    include: socialMessageInclude,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: options.limit + 1,
  });

  const { records, nextCursor } = toSocialPage(rows, options.limit);

  return {
    items: records.map((record) => toSocialMessage(record, '')),
    nextCursor,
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
  const replies = await listSocialReplies(leagueId, userId, postId, options, access);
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
  checkedAccess?: LeagueSocialAccess
): Promise<SocialCursorPage<SocialReply>> {
  const { seasonId } = await reuseLeagueSocialAccess(leagueId, userId, checkedAccess);
  const cursor = decodeSocialCursor(options.cursor ?? null);
  if (options.cursor && !cursor) {
    throw new SocialError('VALIDATION', 'Invalid reply cursor');
  }

  const rows = await prisma.socialReply.findMany({
    where: {
      postId,
      leagueId,
      seasonId,
      authorUserId: { notIn: await listBlockedUserIds(userId) },
      ...(cursor ? afterSocialCursor(cursor) : {}),
    },
    include: socialReplyInclude,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: options.limit + 1,
  });

  const { records, nextCursor } = toSocialPage(rows, options.limit);

  return {
    items: records.reverse().map((record) => toSocialReply(record, userId)),
    nextCursor,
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
