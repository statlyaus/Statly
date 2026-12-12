import 'server-only';

import type { Prisma } from '@prisma/client';

import { prisma } from '@/lib/prisma';
import {
  DEFAULT_SOCIAL_NOTIFICATION_PREFERENCES,
  type LeagueNotificationKind,
  type LeagueNotificationList,
  type SocialNotificationPreferences,
} from '@/types/social';

import { isActivePrismaMembership } from '../activeMembership';

import { requireLeagueSocialAccess, type LeagueSocialAccess } from './socialAccess';
import { SocialError } from './socialErrors';
import { markNotificationsReadSchema } from './socialValidation';

const NOTIFICATION_LIST_SIZE = 30;

/** The chat settings switch that turns each kind of notice on. */
const KIND_SWITCH: Record<LeagueNotificationKind, keyof SocialNotificationPreferences> = {
  ANNOUNCEMENT: 'announcements',
  TRADE_TALK: 'tradeDiscussions',
  BOARD_POST: 'boardPosts',
};

/** A member's chat switches from `notificationSettingsJson.social`, defaults for anything unset. */
export function parseSocialPreferences(value: unknown): SocialNotificationPreferences {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return DEFAULT_SOCIAL_NOTIFICATION_PREFERENCES;
  }
  const stored = value as Record<string, unknown>;
  const social =
    stored.social && typeof stored.social === 'object' && !Array.isArray(stored.social)
      ? (stored.social as Record<string, unknown>)
      : {};
  return Object.fromEntries(
    Object.entries(DEFAULT_SOCIAL_NOTIFICATION_PREFERENCES).map(([key, fallback]) => [
      key,
      typeof social[key] === 'boolean' ? social[key] : fallback,
    ])
  ) as SocialNotificationPreferences;
}

export function postNotificationKind(post: {
  isAnnouncement: boolean;
  categorySlug: string;
}): LeagueNotificationKind {
  if (post.isAnnouncement) return 'ANNOUNCEMENT';
  return post.categorySlug === 'trades' ? 'TRADE_TALK' : 'BOARD_POST';
}

/**
 * Writes one notice per active member whose switch for this kind (or for all board posts) is on,
 * never the author. Runs in the post's transaction, so a notice exists only for a post that does.
 */
export async function notifyMembersOfPost(
  tx: Prisma.TransactionClient,
  access: LeagueSocialAccess,
  post: { id: string; kind: LeagueNotificationKind }
): Promise<void> {
  const members = await tx.leagueMember.findMany({
    where: { leagueId: access.leagueId, isActive: true, id: { not: access.memberId } },
    select: { id: true, isActive: true, status: true, notificationSettingsJson: true },
  });
  const switchKey = KIND_SWITCH[post.kind];
  // "All message-board posts" covers every category, so it adds to the kind's own switch.
  const recipients = members.filter((member) => {
    if (!isActivePrismaMembership(member)) return false;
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
}

function unreadWhere(access: LeagueSocialAccess) {
  return {
    leagueId: access.leagueId,
    seasonId: access.seasonId,
    recipientMemberId: access.memberId,
    readAt: null,
  };
}

export async function listLeagueNotifications(
  leagueId: string,
  userId: string
): Promise<LeagueNotificationList> {
  const access = await requireLeagueSocialAccess(leagueId, userId);
  const [rows, unread] = await Promise.all([
    prisma.leagueNotification.findMany({
      where: { leagueId, seasonId: access.seasonId, recipientMemberId: access.memberId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: NOTIFICATION_LIST_SIZE,
      select: {
        id: true,
        kind: true,
        readAt: true,
        createdAt: true,
        post: { select: { id: true, title: true, authorMember: { select: { teamName: true } } } },
      },
    }),
    prisma.leagueNotification.count({ where: unreadWhere(access) }),
  ]);

  return {
    unread,
    items: rows.flatMap((row) =>
      row.post
        ? [
            {
              id: row.id,
              kind: row.kind,
              title: row.post.title,
              actorTeamName: row.post.authorMember?.teamName ?? null,
              href: `/leagues/${encodeURIComponent(leagueId)}/social?view=board&post=${encodeURIComponent(row.post.id)}`,
              createdAt: row.createdAt.toISOString(),
              read: row.readAt !== null,
            },
          ]
        : []
    ),
  };
}

/** Marks the given notices, or all of them, read for the signed-in member. */
export async function markLeagueNotificationsRead(
  leagueId: string,
  userId: string,
  input: unknown
): Promise<{ unread: number }> {
  const parsed = markNotificationsReadSchema.safeParse(input);
  if (!parsed.success) {
    throw new SocialError('VALIDATION', 'Notifications to mark read are invalid');
  }
  const access = await requireLeagueSocialAccess(leagueId, userId);
  const ids = 'ids' in parsed.data ? parsed.data.ids : null;
  await prisma.leagueNotification.updateMany({
    where: { ...unreadWhere(access), ...(ids ? { id: { in: ids } } : {}) },
    data: { readAt: new Date() },
  });
  return { unread: await prisma.leagueNotification.count({ where: unreadWhere(access) }) };
}
