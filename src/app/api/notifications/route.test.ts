import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const getAuthenticatedUserIdMock = vi.hoisted(() => vi.fn());
const countMock = vi.hoisted(() => vi.fn());
const findManyMock = vi.hoisted(() => vi.fn());
const updateManyMock = vi.hoisted(() => vi.fn());

vi.mock('@/lib/serverAuth', () => ({
  getAuthenticatedUserId: getAuthenticatedUserIdMock,
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    leagueNotification: {
      count: countMock,
      findMany: findManyMock,
      updateMany: updateManyMock,
    },
  },
}));

import { GET, PATCH } from './route';

describe('/api/notifications', () => {
  beforeEach(() => {
    getAuthenticatedUserIdMock.mockReset();
    countMock.mockReset();
    findManyMock.mockReset();
    updateManyMock.mockReset();
  });

  it('rejects unauthenticated requests with 401', async () => {
    getAuthenticatedUserIdMock.mockResolvedValue(null);
    const res = await GET(new NextRequest('http://localhost/api/notifications'));
    expect(res.status).toBe(401);
  });

  it('returns unread count and formatted cross-league notifications', async () => {
    getAuthenticatedUserIdMock.mockResolvedValue('user-1');
    countMock.mockResolvedValue(1);
    findManyMock.mockResolvedValue([
      {
        id: 'notif-1',
        leagueId: 'league-1',
        kind: 'REPLY',
        postId: null,
        messageId: null,
        readAt: null,
        createdAt: new Date('2026-04-10T10:00:00.000Z'),
        league: { name: 'Super League' },
        post: null,
        reply: { postId: 'post-9', post: { title: 'Round 5 trade chat' } },
        message: null,
      },
    ]);

    const res = await GET(new NextRequest('http://localhost/api/notifications'));
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      data: { unread: number; items: Array<Record<string, unknown>> };
    };
    expect(body.success).toBe(true);
    expect(body.data.unread).toBe(1);
    expect(body.data.items[0]).toEqual({
      id: 'notif-1',
      leagueId: 'league-1',
      leagueName: 'Super League',
      kind: 'REPLY',
      title: 'Round 5 trade chat',
      href: '/leagues/league-1/social?view=board&post=post-9',
      createdAt: '2026-04-10T10:00:00.000Z',
      read: false,
    });
  });

  it('marks all notifications read on PATCH { all: true }', async () => {
    getAuthenticatedUserIdMock.mockResolvedValue('user-1');
    updateManyMock.mockResolvedValue({ count: 3 });

    const res = await PATCH(
      new NextRequest('http://localhost/api/notifications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ all: true }),
      })
    );
    expect(res.status).toBe(200);
    expect(updateManyMock).toHaveBeenCalledTimes(1);
  });
});
