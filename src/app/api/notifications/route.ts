import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

import { prisma } from '@/lib/prisma';
import { getAuthenticatedUserId } from '@/lib/serverAuth';
import type { LeagueNotificationKind } from '@/types/social';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'private, no-store' };
const MAX_NOTIFICATIONS = 25;
const MAX_MARK_READ_IDS = 100;

export interface GlobalNotificationItem {
  id: string;
  leagueId: string;
  leagueName: string;
  kind: LeagueNotificationKind;
  title: string;
  href: string;
  createdAt: string;
  read: boolean;
}

export interface GlobalNotificationList {
  unread: number;
  items: GlobalNotificationItem[];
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
    return `/leagues/${encodedLeague}/social?view=chat`;
  }
  return `/leagues/${encodedLeague}`;
}

function buildNotificationTitle(row: {
  kind: LeagueNotificationKind;
  post: { title: string } | null;
  reply: { post: { title: string } | null } | null;
  message: { content: string } | null;
}): string {
  if (row.post?.title) return row.post.title;
  if (row.reply?.post?.title) return row.reply.post.title;
  if (row.message?.content) {
    const trimmed = row.message.content.trim();
    return trimmed.length > 80 ? `${trimmed.slice(0, 77)}…` : trimmed;
  }
  return row.kind === 'MENTION' ? 'You were mentioned in chat' : 'New league update';
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const userId = await getAuthenticatedUserId(request);
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: NO_STORE });
  }

  const recipientWhere = { recipient: { userId, isActive: true } };
  const [unread, rows] = await Promise.all([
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
        post: { select: { title: true } },
        reply: { select: { postId: true, post: { select: { title: true } } } },
        message: { select: { content: true } },
      },
    }),
  ]);

  const items: GlobalNotificationItem[] = rows.map((row) => ({
    id: row.id,
    leagueId: row.leagueId,
    leagueName: row.league.name,
    kind: row.kind as LeagueNotificationKind,
    title: buildNotificationTitle({
      kind: row.kind as LeagueNotificationKind,
      post: row.post,
      reply: row.reply,
      message: row.message,
    }),
    href: buildNotificationHref(row),
    createdAt: row.createdAt.toISOString(),
    read: row.readAt !== null,
  }));

  return NextResponse.json(
    { success: true, data: { unread, items } satisfies GlobalNotificationList },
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

  const recipientWhere = { recipient: { userId, isActive: true }, readAt: null };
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
