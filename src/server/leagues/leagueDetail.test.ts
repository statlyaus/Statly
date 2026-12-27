import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getLeagueMembershipAccess: vi.fn(),
  leagueFindUnique: vi.fn(),
  waiverPriorityFindMany: vi.fn(),
  getLeagueDraftOperationalReadiness: vi.fn(),
}));

vi.mock('@/server/leagues/membership', () => ({
  getLeagueMembershipAccess: mocks.getLeagueMembershipAccess,
  isActivePrismaMembership: () => true,
}));

vi.mock('@/server/draft/services/DraftReadinessService', () => ({
  getLeagueDraftOperationalReadiness: mocks.getLeagueDraftOperationalReadiness,
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    league: {
      findUnique: mocks.leagueFindUnique,
    },
    leagueMigrationSlot: { count: async () => 0 },
    waiverPriority: {
      findMany: mocks.waiverPriorityFindMany,
    },
  },
}));

import { loadAuthorizedLeagueDetail } from './leagueDetail';

describe('loadAuthorizedLeagueDetail notification settings persistence', () => {
  beforeEach(() => {
    mocks.getLeagueMembershipAccess.mockReset();
    mocks.leagueFindUnique.mockReset();
    mocks.waiverPriorityFindMany.mockReset();
    mocks.getLeagueDraftOperationalReadiness.mockReset();
  });

  it('returns persisted notificationSettings for the viewer and omits other members preferences', async () => {
    mocks.getLeagueMembershipAccess.mockResolvedValue({ isMember: true, memberId: 'member-1' });
    mocks.waiverPriorityFindMany.mockResolvedValue([]);
    mocks.getLeagueDraftOperationalReadiness.mockResolvedValue({
      status: 'NOT_STARTED',
      blockers: [],
    });
    mocks.leagueFindUnique.mockResolvedValue({
      id: 'league-1',
      name: 'Test League',
      inviteCode: 'TEST1234',
      ownerId: 'user-1',
      categoriesJson: ['goals', 'tackles'],
      createdAt: new Date('2026-06-01T00:00:00.000Z'),
      settings: null,
      drafts: [],
      members: [
        {
          id: 'member-1',
          leagueId: 'league-1',
          userId: 'user-1',
          teamName: 'Viewer Team',
          isCoCommissioner: false,
          teamLogoUrl: null,
          teamLogoPositionX: null,
          teamLogoPositionY: null,
          teamLogoZoom: null,
          notificationSettingsJson: {
            tradePush: false,
            waiverPush: true,
            draftReminder: false,
            scoringAlerts: false,
          },
          joinedAt: new Date('2026-06-01T00:00:00.000Z'),
          isActive: true,
          status: 'ACTIVE',
          user: { id: 'user-1' },
        },
        {
          id: 'member-2',
          leagueId: 'league-1',
          userId: 'user-2',
          teamName: 'Other Team',
          isCoCommissioner: true,
          teamLogoUrl: null,
          teamLogoPositionX: null,
          teamLogoPositionY: null,
          teamLogoZoom: null,
          notificationSettingsJson: {
            tradePush: false,
            waiverPush: false,
            draftReminder: false,
            scoringAlerts: false,
          },
          joinedAt: new Date('2026-06-02T00:00:00.000Z'),
          isActive: true,
          status: 'ACTIVE',
          user: { id: 'user-2' },
        },
      ],
    });

    const result = await loadAuthorizedLeagueDetail('league-1', 'user-1');

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const viewer = result.members.find((member) => member.userId === 'user-1');
    const other = result.members.find((member) => member.userId === 'user-2');

    expect(viewer?.notificationSettings).toEqual({
      lineupReminder: true,
      emailNotifications: true,
      tradePush: false,
      waiverPush: true,
      draftReminder: false,
      scoringAlerts: false,
    });
    expect(other?.notificationSettings).toBeUndefined();
    expect(viewer?.isCoCommissioner).toBe(false);
    expect(other?.isCoCommissioner).toBe(true);
  });

  it.each([
    [null, undefined],
    [
      { lineupReminder: false, emailNotifications: false, social: { boardPosts: true } },
      {
        tradePush: true,
        waiverPush: true,
        draftReminder: true,
        scoringAlerts: true,
        lineupReminder: false,
        emailNotifications: false,
        social: {
          chatInApp: true,
          boardPosts: true,
          ownPostReplies: true,
          announcements: true,
          tradeDiscussions: false,
          mentions: true,
          systemActivityInApp: true,
        },
      },
    ],
  ])('fills in the switches a stored %j leaves unset', async (stored, expected) => {
    mocks.getLeagueMembershipAccess.mockResolvedValue({ isMember: true, memberId: 'member-1' });
    mocks.waiverPriorityFindMany.mockResolvedValue([]);
    mocks.getLeagueDraftOperationalReadiness.mockResolvedValue({
      status: 'NOT_STARTED',
      blockers: [],
    });
    mocks.leagueFindUnique.mockResolvedValue({
      id: 'league-1',
      name: 'Test League',
      ownerId: 'user-1',
      categoriesJson: ['goals'],
      createdAt: new Date('2026-06-01T00:00:00.000Z'),
      settings: null,
      drafts: [],
      members: [
        {
          id: 'member-1',
          leagueId: 'league-1',
          userId: 'user-1',
          teamName: 'Viewer Team',
          notificationSettingsJson: stored,
          joinedAt: new Date('2026-06-01T00:00:00.000Z'),
          isActive: true,
          status: 'ACTIVE',
          user: { id: 'user-1' },
        },
      ],
    });

    const result = await loadAuthorizedLeagueDetail('league-1', 'user-1');
    expect(result.ok && result.members[0]?.notificationSettings).toEqual(expected);
  });
});
