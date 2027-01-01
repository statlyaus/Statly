import 'server-only';

import type { Prisma } from '@prisma/client';

import { prisma } from '@/lib/prisma';
import { mentionsToText } from '@/lib/socialMentions';
import {
  announcementPushKey,
  directMessagePushKey,
  enqueuePush,
  mentionPushKey,
  replyPushKey,
} from '@/server/notifications/pushOutbox';
import { type LeagueNotificationKind, type SocialNotificationPreferences } from '@/types/social';

import {
  isActivePrismaMembership,
  LEAGUE_MANAGER_MEMBER_SELECT,
  leagueManagerUserIds,
} from '../activeMembership';
import { parseSocialPreferences } from '../notificationSettings';

import type { LeagueSocialAccess } from './socialAccess';
import { listUsersBlocking } from './socialBlocks';
import { countReviewableCases } from './socialReportState';

/** How much of a mentioning message the notice shows. */
const MENTION_EXCERPT_LENGTH = 80;

type PostNotificationKind = Extract<
  LeagueNotificationKind,
  'ANNOUNCEMENT' | 'TRADE_TALK' | 'BOARD_POST'
>;

/** The chat settings switch that turns each kind of post notice on. */
const KIND_SWITCH: Record<PostNotificationKind, keyof SocialNotificationPreferences> = {
  ANNOUNCEMENT: 'announcements',
  TRADE_TALK: 'tradeDiscussions',
  BOARD_POST: 'boardPosts',
};

export function postNotificationKind(post: {
  isAnnouncement: boolean;
  categorySlug: string;
}): PostNotificationKind {
  if (post.isAnnouncement) return 'ANNOUNCEMENT';
  return post.categorySlug === 'trades' ? 'TRADE_TALK' : 'BOARD_POST';
}

/**
 * Writes one notice per active member whose switch for this kind (or for all board posts) is on,
 * never the author or a member who has blocked them. Runs in the post's transaction, so a notice exists only for a post that does.
 */
export async function notifyMembersOfPost(
  tx: Prisma.TransactionClient,
  access: LeagueSocialAccess,
  post: { id: string; kind: PostNotificationKind }
): Promise<void> {
  const members = await tx.leagueMember.findMany({
    where: { leagueId: access.leagueId, isActive: true, id: { not: access.memberId } },
    select: {
      id: true,
      userId: true,
      isActive: true,
      status: true,
      notificationSettingsJson: true,
    },
  });
  const switchKey = KIND_SWITCH[post.kind];
  const blockers = await listUsersBlocking(
    access.userId,
    members.map((member) => member.userId),
    tx
  );
  // "All message-board posts" covers every category, so it adds to the kind's own switch.
  const recipients = members.filter((member) => {
    if (!isActivePrismaMembership(member) || blockers.has(member.userId)) return false;
    const preferences = parseSocialPreferences(member.notificationSettingsJson);
    return preferences[switchKey] || preferences.boardPosts;
  });
  if (recipients.length === 0) return;
  await tx.leagueNotification.createMany({
    data: recipients.map((member) => ({
      leagueId: access.leagueId,
      seasonId: access.seasonId,
      recipientMemberId: member.id,
      kind: post.kind,
      postId: post.id,
    })),
    skipDuplicates: true,
  });
  // Only announcements reach phones; the bell is enough for the rest of the boards.
  if (post.kind !== 'ANNOUNCEMENT') return;
  await enqueuePush(tx, {
    leagueId: access.leagueId,
    userIds: recipients.map((member) => member.userId),
    eventKey: announcementPushKey(post.id),
    eventType: 'ANNOUNCEMENT',
    title: 'New announcement',
    body: ({ league, actor }) => `${actor} posted an announcement in ${league}.`,
    actorMemberId: access.memberId,
    path: boardPostPushPath(post.id),
  });
}

/**
 * Tells a post's author about a reply when their "Replies to my posts" switch is on, never for
 * their own reply or for one by a coach they have blocked. Runs in the reply's transaction.
 */
export async function notifyPostAuthorOfReply(
  tx: Prisma.TransactionClient,
  access: LeagueSocialAccess,
  reply: { id: string; postId: string; postAuthorMemberId: string | null }
): Promise<void> {
  if (!reply.postAuthorMemberId || reply.postAuthorMemberId === access.memberId) return;
  const author = await tx.leagueMember.findFirst({
    where: { id: reply.postAuthorMemberId, leagueId: access.leagueId },
    select: {
      id: true,
      userId: true,
      isActive: true,
      status: true,
      notificationSettingsJson: true,
    },
  });
  if (!author || !isActivePrismaMembership(author)) return;
  if (!parseSocialPreferences(author.notificationSettingsJson).ownPostReplies) return;
  if ((await listUsersBlocking(access.userId, [author.userId], tx)).size > 0) return;
  await tx.leagueNotification.createMany({
    data: [
      {
        leagueId: access.leagueId,
        seasonId: access.seasonId,
        recipientMemberId: author.id,
        kind: 'REPLY',
        replyId: reply.id,
      },
    ],
    skipDuplicates: true,
  });
  await enqueuePush(tx, {
    leagueId: access.leagueId,
    userIds: [author.userId],
    eventKey: replyPushKey(reply.id),
    eventType: 'REPLY',
    title: 'New reply',
    body: ({ league, actor }) => `${actor} replied to your post in ${league}.`,
    actorMemberId: access.memberId,
    path: boardPostPushPath(reply.postId),
  });
}

/**
 * Tells each active member a new league chat message mentions, when their "Mentions" switch is on,
 * never the author or a member who has blocked them. Runs in the message's transaction. Edits and restores never call this, so they
 * never notify.
 */
export async function notifyMentionedMembers(
  tx: Prisma.TransactionClient,
  access: LeagueSocialAccess,
  message: { id: string; mentionedMemberIds: readonly string[] }
): Promise<void> {
  const ids = message.mentionedMemberIds.filter((id) => id !== access.memberId);
  if (ids.length === 0) return;
  const members = await tx.leagueMember.findMany({
    where: { leagueId: access.leagueId, id: { in: ids }, isActive: true },
    select: {
      id: true,
      userId: true,
      isActive: true,
      status: true,
      notificationSettingsJson: true,
    },
  });
  const blockers = await listUsersBlocking(
    access.userId,
    members.map((member) => member.userId),
    tx
  );
  const recipients = members.filter(
    (member) =>
      isActivePrismaMembership(member) &&
      !blockers.has(member.userId) &&
      parseSocialPreferences(member.notificationSettingsJson).mentions
  );
  if (recipients.length === 0) return;
  await tx.leagueNotification.createMany({
    data: recipients.map((member) => ({
      leagueId: access.leagueId,
      seasonId: access.seasonId,
      recipientMemberId: member.id,
      kind: 'MENTION' as const,
      messageId: message.id,
    })),
    skipDuplicates: true,
  });
  await enqueuePush(tx, {
    leagueId: access.leagueId,
    userIds: recipients.map((member) => member.userId),
    eventKey: mentionPushKey(message.id),
    eventType: 'MENTION',
    title: 'You were mentioned',
    body: ({ league, actor }) => `${actor} mentioned you in ${league} chat.`,
    actorMemberId: access.memberId,
    path: '/chat/league',
  });
}

/**
 * Tells the other coaches in a DM or group on their phones, never the author, anyone who has muted
 * or left the conversation, or anyone who has blocked the author. What was written stays out: a
 * phone shows this on its lock screen. Runs in the message's transaction.
 */
export async function pushConversationMessage(
  tx: Prisma.TransactionClient,
  access: LeagueSocialAccess,
  message: { id: string; conversationId: string }
): Promise<void> {
  const coaches = await tx.socialConversationMember.findMany({
    where: {
      conversationId: message.conversationId,
      userId: { not: access.userId },
      leftAt: null,
      mutedAt: null,
    },
    select: {
      userId: true,
      member: { select: { isActive: true, status: true, notificationSettingsJson: true } },
    },
  });
  const userIds = coaches
    .filter(
      ({ member }) =>
        isActivePrismaMembership(member) &&
        parseSocialPreferences(member.notificationSettingsJson).chatInApp
    )
    .map(({ userId }) => userId);
  const blockers = await listUsersBlocking(access.userId, userIds, tx);
  await enqueuePush(tx, {
    leagueId: access.leagueId,
    userIds: userIds.filter((userId) => !blockers.has(userId)),
    eventKey: directMessagePushKey(message.id),
    eventType: 'DIRECT_MESSAGE',
    title: 'New message',
    body: ({ league, actor }) => `${actor} sent you a message in ${league}.`,
    actorMemberId: access.memberId,
    path: `/chat/${encodeURIComponent(message.conversationId)}`,
  });
}

/** A post's page in the app; the bell links to the same post on the site. */
function boardPostPushPath(postId: string): string {
  return `/chat/posts/${encodeURIComponent(postId)}`;
}

/** The start of a message as plain text, mentions shown as `@Team Name`. */
export function messageExcerpt(content: string, names: ReadonlyMap<string, string>): string {
  const text = mentionsToText(
    content,
    [...names].map(([memberId, teamName]) => ({ memberId, teamName }))
  )
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > MENTION_EXCERPT_LENGTH
    ? `${text.slice(0, MENTION_EXCERPT_LENGTH - 1).trimEnd()}…`
    : text;
}

export function reportsHref(leagueId: string): string {
  return `/leagues/${encodeURIComponent(leagueId)}/social/reports`;
}

function unreadWhere(access: LeagueSocialAccess) {
  return {
    leagueId: access.leagueId,
    seasonId: access.seasonId,
    recipientMemberId: access.memberId,
    readAt: null,
  };
}

/** Counted from the open reports each time, so it is gone the moment the last one is handled. */
function reportsToReviewItem(
  leagueId: string,
  review: { count: number; latestReportAt: Date | null }
) {
  if (!review.latestReportAt) return null;
  return {
    id: `reports-to-review:${leagueId}`,
    kind: 'REPORT' as const,
    title: review.count === 1 ? 'One report to review' : `${review.count} reports to review`,
    href: reportsHref(leagueId),
    createdAt: review.latestReportAt.toISOString(),
    read: false,
  };
}

/** The reports waiting for this user in every league they manage, one item a league, newest first. */
export async function listReportsToReview(userId: string) {
  const leagues = await prisma.league.findMany({
    where: {
      socialReports: { some: { status: 'OPEN' } },
      members: { some: { userId, isActive: true } },
    },
    select: {
      id: true,
      name: true,
      ownerId: true,
      activeSeasonId: true,
      members: { where: { userId }, select: LEAGUE_MANAGER_MEMBER_SELECT },
    },
  });
  const reviews = await Promise.all(
    leagues.map(async (league) => {
      if (!league.activeSeasonId) return [];
      const review = await countReviewableCases(prisma, {
        leagueId: league.id,
        seasonId: league.activeSeasonId,
        userId,
        canManage: leagueManagerUserIds(league).includes(userId),
      });
      const item = reportsToReviewItem(league.id, review);
      return item
        ? [{ count: review.count, item: { ...item, leagueId: league.id, leagueName: league.name } }]
        : [];
    })
  );
  const waiting = reviews
    .flat()
    .sort((left, right) => right.item.createdAt.localeCompare(left.item.createdAt));
  return {
    count: waiting.reduce((total, { count }) => total + count, 0),
    items: waiting.map(({ item }) => item),
  };
}

/** Marks any unread notifications for a post (including its replies) as read when opened. */
export async function markPostNotificationsRead(
  access: LeagueSocialAccess,
  postId: string
): Promise<void> {
  await prisma.leagueNotification.updateMany({
    where: {
      ...unreadWhere(access),
      OR: [{ postId }, { reply: { postId } }],
    },
    data: { readAt: new Date() },
  });
}
