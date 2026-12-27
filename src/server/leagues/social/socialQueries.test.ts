import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  requireLeagueSocialAccess: vi.fn(),
  socialMessageFindMany: vi.fn(),
  socialBoardCategoryFindMany: vi.fn(),
  socialReadStateFindMany: vi.fn(),
  socialOutboxAggregate: vi.fn(),
  socialOutboxCount: vi.fn(),
  leagueMemberFindFirst: vi.fn(),
  leagueMemberFindMany: vi.fn(),
  loadMentionNames: vi.fn(),
  socialConversationMemberFindMany: vi.fn(),
  socialConversationFindUnique: vi.fn(),
}));

vi.mock('server-only', () => ({}));

vi.mock('./socialAccess', () => ({
  requireLeagueSocialAccess: mocks.requireLeagueSocialAccess,
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    socialMessage: { findMany: mocks.socialMessageFindMany },
    socialBoardCategory: { findMany: mocks.socialBoardCategoryFindMany },
    socialReadState: { findMany: mocks.socialReadStateFindMany },
    socialOutboxEvent: {
      aggregate: mocks.socialOutboxAggregate,
      count: mocks.socialOutboxCount,
    },
    leagueMember: {
      findFirst: mocks.leagueMemberFindFirst,
      findMany: mocks.leagueMemberFindMany,
    },
    socialConversationMember: { findMany: mocks.socialConversationMemberFindMany },
    socialConversation: { findUnique: mocks.socialConversationFindUnique },
    socialBlock: { findMany: vi.fn().mockResolvedValue([]) },
  },
}));

vi.mock('./socialDto', () => ({
  loadMentionNames: mocks.loadMentionNames,
  socialMessageInclude: {},
  socialPostInclude: {},
  socialReplyInclude: {},
  toSocialCategory: vi.fn((category) => category),
  toSocialMessage: vi.fn((message) => ({ ...message, type: message.type.toLowerCase() })),
  toSocialPost: vi.fn((post) => post),
  toSocialReply: vi.fn((reply) => reply),
}));

import { getLeagueSocialSummary, listSocialActivity, listSocialMessages } from './socialQueries';

describe('league social activity queries', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireLeagueSocialAccess.mockResolvedValue({
      leagueId: 'league-1',
      seasonId: 'season-1',
      userId: 'user-1',
      memberId: 'member-1',
      canManage: false,
      canPublish: true,
      standardsAccepted: true,
      mutedUntil: null,
    });
    mocks.socialMessageFindMany.mockResolvedValue([]);
    mocks.socialBoardCategoryFindMany.mockResolvedValue([]);
    mocks.socialReadStateFindMany.mockResolvedValue([]);
    mocks.socialOutboxAggregate.mockImplementation(
      ({ where }: { where: { channel: 'CHAT' | 'BOARD' | 'ACTIVITY' } }) =>
        Promise.resolve({
          _max: {
            sequence: where.channel === 'CHAT' ? 10 : where.channel === 'BOARD' ? 20 : 30,
          },
        })
    );
    mocks.socialOutboxCount.mockImplementation(
      ({ where }: { where: { channel: 'CHAT' | 'BOARD' | 'ACTIVITY' } }) =>
        Promise.resolve(where.channel === 'CHAT' ? 1 : where.channel === 'BOARD' ? 2 : 3)
    );
    mocks.leagueMemberFindFirst.mockResolvedValue({ notificationSettingsJson: null });
    mocks.leagueMemberFindMany.mockResolvedValue([
      { id: 'member-2', teamName: 'Cats', isActive: true, status: 'ACTIVE' },
      { id: 'member-3', teamName: 'Gone', isActive: true, status: 'REMOVED' },
    ]);
    mocks.loadMentionNames.mockResolvedValue(new Map());
    mocks.socialConversationMemberFindMany.mockResolvedValue([]);
    mocks.socialConversationFindUnique.mockResolvedValue({ id: 'league-chat' });
  });

  it('keeps member chat and automated activity in separate league-season queries', async () => {
    await listSocialMessages('league-1', 'user-1', { limit: 25 });
    expect(mocks.socialMessageFindMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          leagueId: 'league-1',
          seasonId: 'season-1',
          type: 'MEMBER',
        }),
      })
    );

    await listSocialActivity('league-1', 'user-1', { limit: 25 });
    expect(mocks.socialMessageFindMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          leagueId: 'league-1',
          seasonId: 'season-1',
          type: 'SYSTEM',
        }),
      })
    );
  });

  it('reuses an access check only for the same league and user', async () => {
    const access = await mocks.requireLeagueSocialAccess();
    mocks.requireLeagueSocialAccess.mockClear();
    await listSocialMessages('league-1', 'user-1', { limit: 25 }, access);
    expect(mocks.requireLeagueSocialAccess).not.toHaveBeenCalled();

    mocks.requireLeagueSocialAccess.mockRejectedValue(new Error('not a member'));
    await expect(listSocialMessages('league-2', 'user-1', { limit: 25 }, access)).rejects.toThrow(
      'not a member'
    );
    await expect(listSocialMessages('league-1', 'user-2', { limit: 25 }, access)).rejects.toThrow(
      'not a member'
    );
  });

  it('reports independent chat, board, and activity cursors and unread counts', async () => {
    await expect(getLeagueSocialSummary('league-1', 'user-1')).resolves.toMatchObject({
      leagueConversationId: 'league-chat',
      unread: { chat: 1, conversations: 0, board: 2, activity: 3 },
      latestSequence: { chat: 10, board: 20, activity: 30 },
    });

    expect(mocks.socialOutboxAggregate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ channel: 'ACTIVITY' }),
      })
    );
    expect(mocks.socialOutboxCount).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          channel: 'ACTIVITY',
          sequence: { gt: 0 },
          // Edits, removals and read receipts are not unread content.
          eventType: {
            in: ['social:message', 'social:activity', 'social:post', 'social:reply'],
          },
        }),
      })
    );
  });

  it('counts DMs and groups apart from league chat, and only reads the league conversation', async () => {
    mocks.socialConversationMemberFindMany.mockResolvedValue([
      { conversationId: 'dm-1', lastReadSequence: 0 },
    ]);
    mocks.socialConversationFindUnique.mockResolvedValue(null);

    await expect(getLeagueSocialSummary('league-1', 'user-1')).resolves.toMatchObject({
      leagueConversationId: null,
      unread: { chat: 1, conversations: 1 },
    });
    expect(mocks.socialConversationFindUnique).toHaveBeenCalledWith({
      where: { seasonId_uniqueKey: { seasonId: 'season-1', uniqueKey: 'league' } },
      select: { id: true },
    });
  });
});
