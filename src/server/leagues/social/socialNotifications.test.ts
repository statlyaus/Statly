import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  requireLeagueSocialAccess: vi.fn(),
  findMany: vi.fn(),
  count: vi.fn(),
  updateMany: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/prisma', () => ({
  prisma: {
    leagueNotification: {
      findMany: mocks.findMany,
      count: mocks.count,
      updateMany: mocks.updateMany,
    },
  },
}));
vi.mock('./socialAccess', () => ({ requireLeagueSocialAccess: mocks.requireLeagueSocialAccess }));

import {
  listLeagueNotifications,
  markLeagueNotificationsRead,
  notifyMembersOfPost,
  notifyPostAuthorOfReply,
  postNotificationKind,
} from './socialNotifications';

const access = {
  leagueId: 'league-1',
  seasonId: 'season-1',
  userId: 'user-1',
  memberId: 'member-1',
  canManage: false,
  canPublish: true,
  standardsAccepted: true,
  mutedUntil: null,
};

function settings(social: Record<string, boolean>) {
  return { social };
}

describe('league notifications', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireLeagueSocialAccess.mockResolvedValue(access);
  });

  it('names the kind from the announcement flag, then the category', () => {
    expect(postNotificationKind({ isAnnouncement: true, categorySlug: 'announcements' })).toBe(
      'ANNOUNCEMENT'
    );
    expect(postNotificationKind({ isAnnouncement: false, categorySlug: 'trades' })).toBe(
      'TRADE_TALK'
    );
    expect(postNotificationKind({ isAnnouncement: false, categorySlug: 'general' })).toBe(
      'BOARD_POST'
    );
  });

  it('writes a notice only for other active members whose switch is on', async () => {
    const tx = {
      leagueMember: {
        findMany: vi.fn().mockResolvedValue([
          { id: 'member-2', isActive: true, status: 'ACTIVE', notificationSettingsJson: null },
          {
            id: 'member-3',
            isActive: true,
            status: 'ACTIVE',
            notificationSettingsJson: settings({ tradeDiscussions: true }),
          },
          {
            id: 'member-4',
            isActive: true,
            status: 'ACTIVE',
            notificationSettingsJson: settings({ boardPosts: true }),
          },
          {
            id: 'member-5',
            isActive: true,
            status: 'REMOVED',
            notificationSettingsJson: settings({ boardPosts: true }),
          },
        ]),
      },
      leagueNotification: { createMany: vi.fn() },
    };

    await notifyMembersOfPost(tx as never, access, { id: 'post-1', kind: 'TRADE_TALK' });

    expect(tx.leagueMember.findMany).toHaveBeenCalledWith({
      where: { leagueId: 'league-1', isActive: true, id: { not: 'member-1' } },
      select: { id: true, isActive: true, status: true, notificationSettingsJson: true },
    });
    const { data, skipDuplicates } = tx.leagueNotification.createMany.mock.calls[0][0];
    expect(skipDuplicates).toBe(true);
    // member-2 keeps the default (trade talk off); member-4's all-posts switch covers trades;
    // member-5 is removed.
    expect(data.map((row: { recipientMemberId: string }) => row.recipientMemberId)).toEqual([
      'member-3',
      'member-4',
    ]);
    expect(data[0]).toEqual({
      leagueId: 'league-1',
      seasonId: 'season-1',
      recipientMemberId: 'member-3',
      kind: 'TRADE_TALK',
      postId: 'post-1',
    });
  });

  it('sends announcements by default and writes nothing when nobody is on', async () => {
    const tx = {
      leagueMember: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'member-2',
            isActive: true,
            status: 'ACTIVE',
            notificationSettingsJson: settings({ announcements: false }),
          },
        ]),
      },
      leagueNotification: { createMany: vi.fn() },
    };
    await notifyMembersOfPost(tx as never, access, { id: 'post-1', kind: 'ANNOUNCEMENT' });
    expect(tx.leagueNotification.createMany).not.toHaveBeenCalled();

    tx.leagueMember.findMany.mockResolvedValue([
      { id: 'member-2', isActive: true, status: 'ACTIVE', notificationSettingsJson: {} },
    ]);
    await notifyMembersOfPost(tx as never, access, { id: 'post-1', kind: 'ANNOUNCEMENT' });
    expect(tx.leagueNotification.createMany).toHaveBeenCalledTimes(1);
  });

  it("tells the post's author about a reply when their switch is on", async () => {
    const author = {
      id: 'member-2',
      isActive: true,
      status: 'ACTIVE',
      notificationSettingsJson: null,
    };
    const tx = {
      leagueMember: { findFirst: vi.fn().mockResolvedValue(author) },
      leagueNotification: { createMany: vi.fn() },
    };

    await notifyPostAuthorOfReply(tx as never, access, {
      id: 'reply-1',
      postAuthorMemberId: 'member-2',
    });
    expect(tx.leagueMember.findFirst.mock.calls[0][0].where).toEqual({
      id: 'member-2',
      leagueId: 'league-1',
    });
    expect(tx.leagueNotification.createMany).toHaveBeenCalledWith({
      data: [
        {
          leagueId: 'league-1',
          seasonId: 'season-1',
          recipientMemberId: 'member-2',
          kind: 'REPLY',
          replyId: 'reply-1',
        },
      ],
      skipDuplicates: true,
    });

    // Own reply, switch off, or removed author: nothing.
    tx.leagueNotification.createMany.mockClear();
    await notifyPostAuthorOfReply(tx as never, access, {
      id: 'reply-2',
      postAuthorMemberId: 'member-1',
    });
    tx.leagueMember.findFirst.mockResolvedValue({
      ...author,
      notificationSettingsJson: settings({ ownPostReplies: false }),
    });
    await notifyPostAuthorOfReply(tx as never, access, {
      id: 'reply-3',
      postAuthorMemberId: 'member-2',
    });
    tx.leagueMember.findFirst.mockResolvedValue({ ...author, status: 'REMOVED' });
    await notifyPostAuthorOfReply(tx as never, access, {
      id: 'reply-4',
      postAuthorMemberId: 'member-2',
    });
    expect(tx.leagueNotification.createMany).not.toHaveBeenCalled();
  });

  it("lists the member's notices in this league and season with a link to the post", async () => {
    mocks.findMany.mockResolvedValue([
      {
        id: 'n-1',
        kind: 'ANNOUNCEMENT',
        readAt: null,
        createdAt: new Date('2026-12-13T01:00:00Z'),
        post: { id: 'post-1', title: 'Draft night', authorMember: { teamName: 'Magpies' } },
        reply: null,
      },
      {
        id: 'n-2',
        kind: 'BOARD_POST',
        readAt: new Date('2026-12-13T02:00:00Z'),
        createdAt: new Date('2026-12-12T01:00:00Z'),
        post: { id: 'post-2', title: 'Hello', authorMember: null },
        reply: null,
      },
      {
        id: 'n-3',
        kind: 'REPLY',
        readAt: null,
        createdAt: new Date('2026-12-11T01:00:00Z'),
        post: null,
        reply: {
          post: { id: 'post-3', title: 'Trade ideas' },
          authorMember: { teamName: 'Swans' },
        },
      },
    ]);
    mocks.count.mockResolvedValue(1);

    const result = await listLeagueNotifications('league-1', 'user-1');

    expect(mocks.findMany.mock.calls[0][0].where).toEqual({
      leagueId: 'league-1',
      seasonId: 'season-1',
      recipientMemberId: 'member-1',
    });
    expect(result).toEqual({
      unread: 1,
      items: [
        {
          id: 'n-1',
          kind: 'ANNOUNCEMENT',
          title: 'Draft night',
          actorTeamName: 'Magpies',
          href: '/leagues/league-1/social?view=board&post=post-1',
          createdAt: '2026-12-13T01:00:00.000Z',
          read: false,
        },
        {
          id: 'n-2',
          kind: 'BOARD_POST',
          title: 'Hello',
          actorTeamName: null,
          href: '/leagues/league-1/social?view=board&post=post-2',
          createdAt: '2026-12-12T01:00:00.000Z',
          read: true,
        },
        {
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

  it("marks only the member's own unread notices read", async () => {
    mocks.count.mockResolvedValue(0);

    await expect(
      markLeagueNotificationsRead('league-1', 'user-1', { ids: ['n-1'] })
    ).resolves.toEqual({ unread: 0 });
    expect(mocks.updateMany.mock.calls[0][0].where).toEqual({
      leagueId: 'league-1',
      seasonId: 'season-1',
      recipientMemberId: 'member-1',
      readAt: null,
      id: { in: ['n-1'] },
    });

    await markLeagueNotificationsRead('league-1', 'user-1', { all: true });
    expect(mocks.updateMany.mock.calls[1][0].where).not.toHaveProperty('id');

    await expect(markLeagueNotificationsRead('league-1', 'user-1', {})).rejects.toMatchObject({
      code: 'VALIDATION',
    });
  });
});
