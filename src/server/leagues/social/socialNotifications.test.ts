import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/prisma', () => ({ prisma: {} }));

import {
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
});
