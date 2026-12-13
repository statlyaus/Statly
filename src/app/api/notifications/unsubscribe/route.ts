import { type NextRequest, NextResponse } from 'next/server';

import { prisma } from '@/lib/prisma';
import { verifyUnsubscribeToken } from '@/server/notifications/unsubscribeToken';

export const runtime = 'nodejs';

async function applyEmailUnsubscribe(token: string): Promise<NextResponse> {
  const payload = verifyUnsubscribeToken(token);
  if (!payload) {
    return NextResponse.json(
      { error: 'Invalid or expired unsubscribe link.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const memberships = await prisma.leagueMember.findMany({
    where: {
      userId: payload.userId,
      ...(payload.leagueId ? { leagueId: payload.leagueId } : {}),
      isActive: true,
    },
    select: { id: true, notificationSettingsJson: true },
  });

  await Promise.all(
    memberships.map((membership) => {
      const existing =
        membership.notificationSettingsJson &&
        typeof membership.notificationSettingsJson === 'object' &&
        !Array.isArray(membership.notificationSettingsJson)
          ? (membership.notificationSettingsJson as Record<string, unknown>)
          : {};
      return prisma.leagueMember.update({
        where: { id: membership.id },
        data: {
          notificationSettingsJson: {
            ...existing,
            emailNotifications: false,
          },
        },
      });
    })
  );

  return NextResponse.json(
    {
      ok: true,
      message: 'You have been unsubscribed from Statly league emails.',
      updatedLeagues: memberships.length,
    },
    { status: 200, headers: { 'Cache-Control': 'no-store' } }
  );
}

/** Signed one-click email unsubscribe link (human click). */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const token = request.nextUrl.searchParams.get('token') ?? '';
  return applyEmailUnsubscribe(token);
}

/** RFC 8058 one-click email unsubscribe (mail client POST). */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const token = request.nextUrl.searchParams.get('token') ?? '';
  return applyEmailUnsubscribe(token);
}
