import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  access: vi.fn(),
  matchups: vi.fn(),
  standings: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('./membership', () => ({ getLeagueMembershipAccess: mocks.access }));
vi.mock('./matchupReadModel', () => ({ loadLeagueMatchupReadModel: mocks.matchups }));
vi.mock('./standingsHistoryLoader', () => ({ loadLeagueStandingsHistory: mocks.standings }));

import { loadAuthorizedLeagueOverview } from './overviewReadModel';

describe('loadAuthorizedLeagueOverview', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('reads nothing for someone who is not an active member', async () => {
    mocks.access.mockResolvedValue({ isMember: false, canManage: false });

    await expect(
      loadAuthorizedLeagueOverview({ leagueId: 'league-1', userId: 'outsider' })
    ).resolves.toBeNull();
    expect(mocks.matchups).not.toHaveBeenCalled();
    expect(mocks.standings).not.toHaveBeenCalled();
  });

  it('reads this league as this member', async () => {
    mocks.access.mockResolvedValue({ isMember: true, canManage: false, memberId: 'member-1' });
    mocks.matchups.mockResolvedValue({ currentRound: 1, matchups: [] });
    mocks.standings.mockResolvedValue({ teams: [] });

    const overview = await loadAuthorizedLeagueOverview({ leagueId: 'league-1', userId: 'user-1' });

    expect(mocks.matchups).toHaveBeenCalledWith({
      leagueId: 'league-1',
      userId: 'user-1',
      canManage: false,
    });
    expect(mocks.standings).toHaveBeenCalledWith('league-1');
    expect(overview?.standings).toEqual({ teams: [], viewerMemberId: 'member-1' });
  });

  it('is empty when the league is missing, so the page asks the API and shows its error', async () => {
    mocks.access.mockResolvedValue({ isMember: true, canManage: false, memberId: 'member-1' });
    mocks.matchups.mockResolvedValue(null);
    mocks.standings.mockResolvedValue(null);

    await expect(
      loadAuthorizedLeagueOverview({ leagueId: 'league-1', userId: 'user-1' })
    ).resolves.toBeNull();
  });
});
