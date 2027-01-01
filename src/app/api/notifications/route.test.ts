import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getAuthenticatedUserId: vi.fn(),
  count: vi.fn(),
  findMany: vi.fn(),
  updateMany: vi.fn(),
  memberFindMany: vi.fn(),
  leagueFindMany: vi.fn(),
}));

vi.mock('@/lib/serverAuth', () => ({
  getAuthenticatedUserId: mocks.getAuthenticatedUserId,
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    leagueNotification: {
      count: mocks.count,
      findMany: mocks.findMany,
      updateMany: mocks.updateMany,
    },
    leagueMember: { findMany: mocks.memberFindMany },
    league: { findMany: mocks.leagueFindMany },
  },
}));

import { GET, PATCH, type GlobalNotificationList } from './route';

const OWN_CURRENT_NOTICES = {
  recipient: { userId: 'user-1', isActive: true },
  season: { activeForLeague: { isNot: null } },
};

const notice = {
  leagueId: 'league-1',
  league: { name: 'Thursday Footy' },
  postId: null,
  messageId: null,
  readAt: null,
  post: null,
  reply: null,
  message: null,
};

async function list(): Promise<GlobalNotificationList> {
  const response = await GET(new NextRequest('http://localhost/api/notifications'));
  expect(response.status).toBe(200);
  return ((await response.json()) as { data: GlobalNotificationList }).data;
}

const markRead = (body: unknown) =>
  PATCH(
    new NextRequest('http://localhost/api/notifications', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
  );

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getAuthenticatedUserId.mockResolvedValue('user-1');
  mocks.count.mockResolvedValue(1);
  mocks.updateMany.mockResolvedValue({ count: 1 });
  mocks.leagueFindMany.mockResolvedValue([]);
});

describe('GET /api/notifications', () => {
  it('lists a mention as the start of the message, with team names, linking to that message', async () => {
    mocks.findMany.mockResolvedValue([
      {
        ...notice,
        id: 'n-4',
        kind: 'MENTION',
        messageId: 'message-1',
        createdAt: new Date('2026-12-13T03:00:00Z'),
        message: {
          content: `<@member-1> and <@member-9>, ${'trade talk '.repeat(10)}`,
          authorMember: { teamName: 'Hawks' },
        },
      },
    ]);
    mocks.memberFindMany.mockResolvedValue([
      { id: 'member-1', teamName: 'Cats', isActive: true, status: 'ACTIVE' },
    ]);

    const { items } = await list();

    expect(mocks.memberFindMany).toHaveBeenCalledWith({
      where: { leagueId: 'league-1', id: { in: ['member-1', 'member-9'] }, isActive: true },
      select: { id: true, teamName: true, isActive: true, status: true },
    });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      id: 'n-4',
      kind: 'MENTION',
      actorTeamName: 'Hawks',
      href: '/leagues/league-1/social?view=chat&message=message-1',
      read: false,
    });
    expect(items[0].title.startsWith('@Cats and @former member, trade talk')).toBe(true);
    expect(items[0].title.length).toBeLessThanOrEqual(80);
    expect(items[0].title.endsWith('…')).toBe(true);
  });

  it("lists the user's own notices in active seasons with a link to the post", async () => {
    mocks.findMany.mockResolvedValue([
      {
        ...notice,
        id: 'n-1',
        kind: 'ANNOUNCEMENT',
        postId: 'post-1',
        createdAt: new Date('2026-12-13T01:00:00Z'),
        post: { title: 'Draft night', authorMember: { teamName: 'Magpies' } },
      },
      {
        ...notice,
        id: 'n-2',
        kind: 'BOARD_POST',
        postId: 'post-2',
        readAt: new Date('2026-12-13T02:00:00Z'),
        createdAt: new Date('2026-12-12T01:00:00Z'),
        post: { title: 'Hello', authorMember: null },
      },
      {
        ...notice,
        id: 'n-3',
        kind: 'REPLY',
        createdAt: new Date('2026-12-11T01:00:00Z'),
        reply: {
          postId: 'post-3',
          post: { title: 'Trade ideas' },
          authorMember: { teamName: 'Swans' },
        },
      },
    ]);

    const result = await list();

    expect(mocks.findMany.mock.calls[0][0].where).toEqual(OWN_CURRENT_NOTICES);
    expect(mocks.count.mock.calls[0][0].where).toEqual({ ...OWN_CURRENT_NOTICES, readAt: null });
    const league = { leagueId: 'league-1', leagueName: 'Thursday Footy' };
    expect(result).toEqual({
      unread: 1,
      toReview: 0,
      reports: [],
      leagues: [],
      items: [
        {
          ...league,
          id: 'n-1',
          kind: 'ANNOUNCEMENT',
          title: 'Draft night',
          actorTeamName: 'Magpies',
          href: '/leagues/league-1/social?view=board&post=post-1',
          createdAt: '2026-12-13T01:00:00.000Z',
          read: false,
        },
        {
          ...league,
          id: 'n-2',
          kind: 'BOARD_POST',
          title: 'Hello',
          actorTeamName: null,
          href: '/leagues/league-1/social?view=board&post=post-2',
          createdAt: '2026-12-12T01:00:00.000Z',
          read: true,
        },
        {
          ...league,
          id: 'n-3',
          kind: 'REPLY',
          title: 'Trade ideas',
          actorTeamName: 'Swans',
          href: '/leagues/league-1/social?view=board&post=post-3',
          createdAt: '2026-12-11T01:00:00.000Z',
          read: false,
        },
      ],
    });
  });
});

describe('PATCH /api/notifications', () => {
  it("marks only the user's own unread notices read", async () => {
    expect((await markRead({ ids: ['n-1'] })).status).toBe(200);
    expect(mocks.updateMany.mock.calls[0][0].where).toEqual({
      ...OWN_CURRENT_NOTICES,
      readAt: null,
      id: { in: ['n-1'] },
    });

    expect((await markRead({ all: true })).status).toBe(200);
    expect(mocks.updateMany.mock.calls[1][0].where).toEqual({
      ...OWN_CURRENT_NOTICES,
      readAt: null,
    });
  });

  it('rejects a request that names no notices', async () => {
    expect((await markRead({})).status).toBe(400);
    expect(mocks.updateMany).not.toHaveBeenCalled();
  });

  it('rejects requests with more than 100 notification ids', async () => {
    const response = await markRead({ ids: Array.from({ length: 101 }, (_, i) => `notif-${i}`) });

    expect(response.status).toBe(400);
    expect(mocks.updateMany).not.toHaveBeenCalled();
  });

  it('deduplicates notification ids before updating', async () => {
    const response = await markRead({ ids: ['notif-1', 'notif-1', 'notif-2'] });

    expect(response.status).toBe(200);
    expect(mocks.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: { in: ['notif-1', 'notif-2'] },
        }),
      })
    );
  });
});
