import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  userId: vi.fn(),
  access: vi.fn(),
  league: vi.fn(),
  member: vi.fn(),
  matchups: vi.fn(),
  profile: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/serverAuth', () => ({ getAuthenticatedUserId: mocks.userId }));
vi.mock('@/server/leagues/membership', () => ({ getLeagueMembershipAccess: mocks.access }));
vi.mock('@/server/leagues/teamCategoryProfile', () => ({ loadTeamCategoryProfile: mocks.profile }));
vi.mock('@/lib/prisma', () => ({
  prisma: {
    league: { findUnique: mocks.league },
    leagueMember: { findFirst: mocks.member },
    leagueMatchup: { findMany: mocks.matchups },
  },
}));

import { GET } from './route';

const get = () =>
  GET(new NextRequest('http://localhost/api/leagues/league-1/teams/member-2/insights'), {
    params: Promise.resolve({ id: 'league-1', memberId: 'member-2' }),
  });

const result = (homeMemberId: string, awayMemberId: string, home: number, away: number) => ({
  status: 'FINAL',
  homeMemberId,
  awayMemberId,
  homeCategoryWins: home,
  awayCategoryWins: away,
  drawnCategories: 9 - home - away,
  winnerMemberId: null,
});

describe('GET /api/leagues/[id]/teams/[memberId]/insights', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.userId.mockResolvedValue('user-1');
    mocks.access.mockResolvedValue({ isMember: true, memberId: 'member-1' });
    mocks.league.mockResolvedValue({
      id: 'league-1',
      activeSeasonId: 'season-1',
      settings: { competitionRulesVersion: 1 },
    });
    mocks.member.mockResolvedValue({ id: 'member-2' });
    mocks.matchups.mockResolvedValue([]);
    mocks.profile.mockResolvedValue(null);
  });

  it('gives the team’s results oldest first and its best categories first', async () => {
    // Newest first, as the database returns them.
    mocks.matchups.mockResolvedValue([
      result('member-3', 'member-2', 3, 6),
      result('member-2', 'member-4', 2, 7),
      result('member-2', 'member-1', 4, 4),
    ]);
    mocks.profile.mockResolvedValue({
      teamCount: 10,
      provisional: false,
      categories: [
        { key: 'goals', label: 'Goals', rank: 9 },
        { key: 'tackles', label: 'Tackles', rank: 1 },
      ],
    });

    const response = await get();
    expect(response.status).toBe(200);
    expect((await response.json()).data).toEqual({
      form: ['D', 'L', 'W'],
      strengths: {
        teamCount: 10,
        provisional: false,
        categories: [
          { key: 'tackles', label: 'Tackles', rank: 1 },
          { key: 'goals', label: 'Goals', rank: 9 },
        ],
      },
    });
    expect(mocks.profile).toHaveBeenCalledWith({
      leagueId: 'league-1',
      viewerUserId: 'user-1',
      memberId: 'member-2',
    });
  });

  it('still gives the form when the category ranks cannot be read', async () => {
    mocks.matchups.mockResolvedValue([result('member-2', 'member-4', 7, 2)]);
    mocks.profile.mockRejectedValue(new Error('down'));
    expect((await (await get()).json()).data).toEqual({ form: ['W'], strengths: null });
  });

  it('refuses people outside the league, and teams that are not in it', async () => {
    mocks.member.mockResolvedValue(null);
    expect((await get()).status).toBe(404);
    expect(mocks.member.mock.calls[0][0].where).toMatchObject({
      id: 'member-2',
      leagueId: 'league-1',
    });
    mocks.access.mockResolvedValue({ isMember: false });
    expect((await get()).status).toBe(403);
    mocks.userId.mockResolvedValue(null);
    expect((await get()).status).toBe(401);
    expect(mocks.matchups).not.toHaveBeenCalled();
  });
});
