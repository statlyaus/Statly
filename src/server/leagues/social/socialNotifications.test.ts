import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  requireLeagueSocialAccess: vi.fn(),
  findMany: vi.fn(),
  count: vi.fn(),
  updateMany: vi.fn(),
  memberFindMany: vi.fn(),
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    leagueNotification: {
      findMany: mocks.findMany,
      count: mocks.count,
      updateMany: mocks.updateMany,
    },
    leagueMember: { findMany: mocks.memberFindMany },
  },
}));
vi.mock('./socialAccess', () => ({ requireLeagueSocialAccess: mocks.requireLeagueSocialAccess }));

import {
  listLeagueNotifications,
  markLeagueNotificationsRead,
  notifyMembersOfPost,
  notifyMentionedMembers,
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
      socialBlock: { findMany: vi.fn().mockResolvedValue([]) },
      leagueNotification: { createMany: vi.fn() },
      pushDevice: { findMany: vi.fn().mockResolvedValue([]) },
    };

    await notifyMembersOfPost(tx as never, access, { id: 'post-1', kind: 'TRADE_TALK' });

    expect(tx.leagueMember.findMany).toHaveBeenCalledWith({
      where: { leagueId: 'league-1', isActive: true, id: { not: 'member-1' } },
      select: {
        id: true,
        userId: true,
        isActive: true,
        status: true,
        notificationSettingsJson: true,
      },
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
      socialBlock: { findMany: vi.fn().mockResolvedValue([]) },
      leagueNotification: { createMany: vi.fn() },
      pushDevice: { findMany: vi.fn().mockResolvedValue([]) },
    };
    await notifyMembersOfPost(tx as never, access, { id: 'post-1', kind: 'ANNOUNCEMENT' });
    expect(tx.leagueNotification.createMany).not.toHaveBeenCalled();

    tx.leagueMember.findMany.mockResolvedValue([
      { id: 'member-2', isActive: true, status: 'ACTIVE', notificationSettingsJson: {} },
    ]);
    await notifyMembersOfPost(tx as never, access, { id: 'post-1', kind: 'ANNOUNCEMENT' });
    expect(tx.leagueNotification.createMany).toHaveBeenCalledTimes(1);
  });

  it('writes no notice for a member who has blocked the author', async () => {
    const member = (id: string) => ({
      id: `member-${id}`,
      userId: `user-${id}`,
      isActive: true,
      status: 'ACTIVE',
      notificationSettingsJson: null,
    });
    const tx = {
      leagueMember: {
        findMany: vi.fn().mockResolvedValue([member('2'), member('3')]),
        findFirst: vi.fn().mockResolvedValue(member('2')),
      },
      socialBlock: { findMany: vi.fn().mockResolvedValue([{ blockerUserId: 'user-2' }]) },
      leagueNotification: { createMany: vi.fn() },
      pushDevice: { findMany: vi.fn().mockResolvedValue([]) },
    };
    const told = () =>
      tx.leagueNotification.createMany.mock.calls.flatMap(([{ data }]) =>
        data.map((row: { recipientMemberId: string }) => row.recipientMemberId)
      );

    await notifyMembersOfPost(tx as never, access, { id: 'post-1', kind: 'ANNOUNCEMENT' });
    await notifyMentionedMembers(tx as never, access, {
      id: 'message-1',
      mentionedMemberIds: ['member-2', 'member-3'],
    });
    await notifyPostAuthorOfReply(tx as never, access, {
      id: 'reply-1',
      postId: 'post-1',
      postAuthorMemberId: 'member-2',
    });
    expect(told()).toEqual(['member-3', 'member-3']);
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
      socialBlock: { findMany: vi.fn().mockResolvedValue([]) },
      leagueNotification: { createMany: vi.fn() },
      pushDevice: { findMany: vi.fn().mockResolvedValue([]) },
    };

    await notifyPostAuthorOfReply(tx as never, access, {
      id: 'reply-1',
      postId: 'post-1',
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
      postId: 'post-1',
      postAuthorMemberId: 'member-1',
    });
    tx.leagueMember.findFirst.mockResolvedValue({
      ...author,
      notificationSettingsJson: settings({ ownPostReplies: false }),
    });
    await notifyPostAuthorOfReply(tx as never, access, {
      id: 'reply-3',
      postId: 'post-1',
      postAuthorMemberId: 'member-2',
    });
    tx.leagueMember.findFirst.mockResolvedValue({ ...author, status: 'REMOVED' });
    await notifyPostAuthorOfReply(tx as never, access, {
      id: 'reply-4',
      postId: 'post-1',
      postAuthorMemberId: 'member-2',
    });
    expect(tx.leagueNotification.createMany).not.toHaveBeenCalled();
  });

  it('tells each mentioned active member with the switch on, never the author', async () => {
    const tx = {
      leagueMember: {
        findMany: vi.fn().mockResolvedValue([
          { id: 'member-2', isActive: true, status: 'ACTIVE', notificationSettingsJson: null },
          {
            id: 'member-3',
            isActive: true,
            status: 'ACTIVE',
            notificationSettingsJson: settings({ mentions: false }),
          },
          { id: 'member-4', isActive: true, status: 'REMOVED', notificationSettingsJson: null },
        ]),
      },
      socialBlock: { findMany: vi.fn().mockResolvedValue([]) },
      leagueNotification: { createMany: vi.fn() },
      pushDevice: { findMany: vi.fn().mockResolvedValue([]) },
    };

    await notifyMentionedMembers(tx as never, access, {
      id: 'message-1',
      mentionedMemberIds: ['member-1', 'member-2', 'member-3', 'member-4'],
    });

    expect(tx.leagueMember.findMany).toHaveBeenCalledWith({
      where: {
        leagueId: 'league-1',
        id: { in: ['member-2', 'member-3', 'member-4'] },
        isActive: true,
      },
      select: {
        id: true,
        userId: true,
        isActive: true,
        status: true,
        notificationSettingsJson: true,
      },
    });
    expect(tx.leagueNotification.createMany).toHaveBeenCalledWith({
      data: [
        {
          leagueId: 'league-1',
          seasonId: 'season-1',
          recipientMemberId: 'member-2',
          kind: 'MENTION',
          messageId: 'message-1',
        },
      ],
      skipDuplicates: true,
    });

    // Mentioning only yourself reads nothing and writes nothing.
    tx.leagueMember.findMany.mockClear();
    tx.leagueNotification.createMany.mockClear();
    await notifyMentionedMembers(tx as never, access, {
      id: 'message-2',
      mentionedMemberIds: ['member-1'],
    });
    expect(tx.leagueMember.findMany).not.toHaveBeenCalled();
    expect(tx.leagueNotification.createMany).not.toHaveBeenCalled();
  });

  it('lists a mention as the start of the message, with team names, linking to league chat', async () => {
    mocks.findMany.mockResolvedValue([
      {
        id: 'n-4',
        kind: 'MENTION',
        readAt: null,
        createdAt: new Date('2026-12-13T03:00:00Z'),
        post: null,
        reply: null,
        message: {
          id: 'message-7',
          content: `<@member-1> and <@member-9>, ${'trade talk '.repeat(10)}`,
          authorMember: { teamName: 'Hawks' },
        },
      },
    ]);
    mocks.memberFindMany.mockResolvedValue([
      { id: 'member-1', teamName: 'Cats', isActive: true, status: 'ACTIVE' },
    ]);
    mocks.count.mockResolvedValue(1);

    const { items } = await listLeagueNotifications('league-1', 'user-1');

    expect(mocks.memberFindMany).toHaveBeenCalledWith({
      where: { leagueId: 'league-1', id: { in: ['member-1', 'member-9'] }, isActive: true },
      select: { id: true, teamName: true, isActive: true, status: true },
    });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      id: 'n-4',
      kind: 'MENTION',
      actorTeamName: 'Hawks',
      href: '/leagues/league-1/social?view=chat&message=message-7',
      read: false,
    });
    expect(items[0].title.startsWith('@Cats and @former member, trade talk')).toBe(true);
    expect(items[0].title.length).toBeLessThanOrEqual(80);
    expect(items[0].title.endsWith('…')).toBe(true);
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
      toReview: 0,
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
