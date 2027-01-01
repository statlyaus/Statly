import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  requireLeagueSocialAccess: vi.fn(),
  socialMessageFindMany: vi.fn(),
  queryRaw: vi.fn(),
  loadMentionNames: vi.fn(),
}));

vi.mock('./socialAccess', () => ({
  DEFAULT_BOARD_CATEGORY_SLUGS: ['announcements', 'general'],
  requireLeagueSocialAccess: mocks.requireLeagueSocialAccess,
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    socialMessage: { findMany: mocks.socialMessageFindMany },
    $queryRaw: mocks.queryRaw,
    socialBlock: { findMany: vi.fn().mockResolvedValue([]) },
  },
}));

vi.mock('./socialDto', () => ({
  loadMentionNames: mocks.loadMentionNames,
  socialMessageInclude: {},
  socialMessagePageInclude: {},
  socialPostInclude: {},
  socialReplyInclude: {},
  toSocialCategory: vi.fn((category) => category),
  toSocialMessage: vi.fn((message) => ({ ...message, type: message.type.toLowerCase() })),
  toSocialPageMessage: vi.fn((message) => ({ ...message, type: message.type.toLowerCase() })),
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
    mocks.loadMentionNames.mockResolvedValue(new Map());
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
});

// What the statement itself returns is covered on PostgreSQL in tests/integration/socialSummary.test.ts.
describe('league social summary access', () => {
  const row = {
    ownerId: 'user-1',
    seasonId: 'season-1',
    memberId: 'member-1',
    isActive: true,
    status: 'ACTIVE',
    isCoCommissioner: false,
    standardsAccepted: true,
    notificationSettings: null,
    defaultCategories: 2,
    isMuted: false,
    mutedUntil: null,
    leagueConversationId: null,
    categories: [],
    otherMembers: [],
  };

  beforeEach(() => {
    vi.resetAllMocks();
    mocks.requireLeagueSocialAccess.mockRejectedValue(new Error('refused'));
  });

  it('answers an active member of a set-up league from one statement', async () => {
    mocks.queryRaw.mockResolvedValue([row]);
    await expect(getLeagueSocialSummary('league-1', 'user-1')).resolves.toMatchObject({
      memberId: 'member-1',
      canManage: true,
    });
    expect(mocks.queryRaw).toHaveBeenCalledTimes(1);
    expect(mocks.requireLeagueSocialAccess).not.toHaveBeenCalled();
  });

  it.each([
    ['no membership or no active season', []],
    ['an inactive member', [{ ...row, isActive: false }]],
    ['a removed member', [{ ...row, status: 'REMOVED' }]],
    ['a missing default category', [{ ...row, defaultCategories: 1 }]],
  ])('leaves %s to the shared access check', async (_case, rows) => {
    mocks.queryRaw.mockResolvedValue(rows);
    await expect(getLeagueSocialSummary('league-1', 'user-1')).rejects.toThrow('refused');
    expect(mocks.requireLeagueSocialAccess).toHaveBeenCalledWith('league-1', 'user-1');
  });

  it('never answers from a row that still fails after the access check', async () => {
    mocks.requireLeagueSocialAccess.mockResolvedValue({});
    mocks.queryRaw.mockResolvedValue([{ ...row, status: 'REMOVED' }]);
    await expect(getLeagueSocialSummary('league-1', 'user-1')).rejects.toMatchObject({
      code: 'CONFLICT',
    });
  });
});
