import type { Prisma } from '@prisma/client';
import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

import { prisma } from '@/lib/prisma';
import { getAuthenticatedUserId } from '@/lib/serverAuth';
import { describeMoveNotices, MOVE_NOTICE_SELECT } from '@/server/leagues/moveNotices';
import { loadMentionNames } from '@/server/leagues/social/socialDto';
import { listReportsToReview, messageExcerpt } from '@/server/leagues/social/socialNotifications';
import type { LeagueNotificationKind } from '@/types/social';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'private, no-store' };
const MAX_NOTIFICATIONS = 25;
const MAX_MARK_READ_IDS = 100;

/** The user's notices in each league's active season, as each league's own bell shows them. */
function currentNoticesOf(userId: string) {
  return {
    recipient: { userId, isActive: true },
    season: { activeForLeague: { isNot: null } },
  } satisfies Prisma.LeagueNotificationWhereInput;
}

export interface GlobalNotificationItem {
  id: string;
  leagueId: string;
  leagueName: string;
  kind: LeagueNotificationKind;
  title: string;
  /** Who posted, replied or mentioned. A trade names the other team in its title. */
  actorTeamName?: string | null;
  href: string;
  createdAt: string;
  read: boolean;
}

export interface GlobalNotificationList {
  /** Unread `items`, which marking all read clears. */
  unread: number;
  items: GlobalNotificationItem[];
  /** Open reports the user must handle. Apart from `items`, so the phone app shows none it can't open. */
  toReview: number;
  /** One entry for each league with reports in `toReview`. */
  reports: GlobalNotificationItem[];
  /** The user's leagues by name. Each has its own notification switches. */
  leagues: { id: string; name: string }[];
}

function buildNotificationHref(row: {
  leagueId: string;
  postId: string | null;
  reply: { postId: string } | null;
  messageId: string | null;
}): string {
  const encodedLeague = encodeURIComponent(row.leagueId);
  const postId = row.postId ?? row.reply?.postId ?? null;
  if (postId) {
    return `/leagues/${encodedLeague}/social?view=board&post=${encodeURIComponent(postId)}`;
  }
  if (row.messageId) {
    return `/leagues/${encodedLeague}/social?view=chat&message=${encodeURIComponent(row.messageId)}`;
  }
  return `/leagues/${encodedLeague}`;
}

function buildNotificationTitle(
  row: {
    kind: LeagueNotificationKind;
    post: { title: string } | null;
    reply: { post: { title: string } | null } | null;
    message: { content: string } | null;
  },
  mentionNames: ReadonlyMap<string, string>
): string {
  if (row.post?.title) return row.post.title;
  if (row.reply?.post?.title) return row.reply.post.title;
  if (row.message?.content) {
    return messageExcerpt(row.message.content, mentionNames);
  }
  return row.kind === 'MENTION' ? 'You were mentioned in chat' : 'New league update';
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const userId = await getAuthenticatedUserId(request);
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: NO_STORE });
  }

  const recipientWhere = currentNoticesOf(userId);
  const [unread, rows, review, leagues] = await Promise.all([
    prisma.leagueNotification.count({
      where: { ...recipientWhere, readAt: null },
    }),
    prisma.leagueNotification.findMany({
      where: recipientWhere,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: MAX_NOTIFICATIONS,
      select: {
        id: true,
        leagueId: true,
        kind: true,
        postId: true,
        messageId: true,
        readAt: true,
        createdAt: true,
        league: { select: { name: true } },
        post: { select: { title: true, authorMember: { select: { teamName: true } } } },
        reply: {
          select: {
            postId: true,
            post: { select: { title: true } },
            authorMember: { select: { teamName: true } },
          },
        },
        message: { select: { content: true, authorMember: { select: { teamName: true } } } },
        ...MOVE_NOTICE_SELECT,
      },
    }),
    listReportsToReview(userId),
    prisma.league.findMany({
      where: { members: { some: { userId, isActive: true } } },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      select: { id: true, name: true },
    }),
  ]);

  // Names resolve within one league at a time, as they do in that league's chat.
  const leagueIds = [...new Set(rows.flatMap((row) => (row.message ? [row.leagueId] : [])))];
  const mentionNames = new Map(
    await Promise.all(
      leagueIds.map(async (leagueId) => {
        const contents = rows.flatMap((row) =>
          row.message && row.leagueId === leagueId ? [row.message.content] : []
        );
        return [leagueId, await loadMentionNames(prisma, leagueId, contents)] as const;
      })
    )
  );

  const moves = await describeMoveNotices(rows);

  const items: GlobalNotificationItem[] = rows.map((row) => ({
    id: row.id,
    leagueId: row.leagueId,
    leagueName: row.league.name,
    kind: row.kind as LeagueNotificationKind,
    title:
      moves.get(row.id)?.title ??
      buildNotificationTitle(row, mentionNames.get(row.leagueId) ?? new Map()),
    actorTeamName: (row.message ?? row.post ?? row.reply)?.authorMember?.teamName ?? null,
    href: moves.get(row.id)?.href ?? buildNotificationHref(row),
    createdAt: row.createdAt.toISOString(),
    read: row.readAt !== null,
  }));

  return NextResponse.json(
    {
      success: true,
      data: {
        unread,
        items,
        toReview: review.count,
        reports: review.items,
        leagues,
      } satisfies GlobalNotificationList,
    },
    { headers: NO_STORE }
  );
}

export async function PATCH(request: NextRequest): Promise<NextResponse> {
  const userId = await getAuthenticatedUserId(request);
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: NO_STORE });
  }

  const body = (await request.json().catch(() => null)) as {
    all?: unknown;
    ids?: unknown;
  } | null;

  const recipientWhere = { ...currentNoticesOf(userId), readAt: null };
  const now = new Date();

  if (body?.all === true) {
    await prisma.leagueNotification.updateMany({
      where: recipientWhere,
      data: { readAt: now },
    });
    return NextResponse.json({ success: true }, { headers: NO_STORE });
  }

  if (Array.isArray(body?.ids)) {
    if (body.ids.length > MAX_MARK_READ_IDS) {
      return NextResponse.json(
        { error: `Cannot mark more than ${MAX_MARK_READ_IDS} notifications in a single request.` },
        { status: 400, headers: NO_STORE }
      );
    }
    const ids = Array.from(
      new Set(body.ids.filter((id): id is string => typeof id === 'string' && id.length > 0))
    );
    if (ids.length > 0) {
      await prisma.leagueNotification.updateMany({
        where: { ...recipientWhere, id: { in: ids } },
        data: { readAt: now },
      });
    }
    return NextResponse.json({ success: true }, { headers: NO_STORE });
  }

  return NextResponse.json(
    { error: 'Expected { all: true } or { ids: string[] }.' },
    { status: 400, headers: NO_STORE }
  );
}
