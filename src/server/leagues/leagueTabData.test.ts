import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  access: vi.fn(),
  matchups: vi.fn(),
  history: vi.fn(),
  live: vi.fn(),
  lineup: vi.fn(),
  waivers: vi.fn(),
  players: vi.fn(),
}));
vi.mock('./leaguePlayerResearchReadModel', () => ({
  loadLeaguePlayerResearchSnapshot: mocks.players,
}));
vi.mock('./membership', () => ({ getLeagueMembershipAccess: mocks.access }));
vi.mock('./matchupReadModel', () => ({ loadLeagueMatchupReadModel: mocks.matchups }));
vi.mock('./standingsHistoryLoader', () => ({
  loadLeagueStandingsHistory: mocks.history,
  withLiveScores: mocks.live,
}));
vi.mock('./lineupPage', () => ({ loadLineupPage: mocks.lineup }));
vi.mock('@/server/waivers/waiverPage', () => ({ loadWaiverPage: mocks.waivers }));

import {
  loadAuthorizedLineup,
  loadAuthorizedMatchups,
  loadAuthorizedPlayersPreview,
  loadAuthorizedStandings,
  loadAuthorizedWaivers,
} from './leagueTabData';

const viewer = { leagueId: 'league-1', userId: 'user-1' };

describe('league tab data sent with the page', () => {
  beforeEach(() => vi.resetAllMocks());

  it('reads nothing for someone who is not in the league', async () => {
    mocks.access.mockResolvedValue({ isMember: false });
    mocks.lineup.mockResolvedValue({ ok: false, status: 403, error: 'Forbidden' });
    mocks.waivers.mockResolvedValue(null);

    expect(await loadAuthorizedMatchups(viewer)).toBeNull();
    expect(await loadAuthorizedStandings(viewer)).toBeNull();
    expect(await loadAuthorizedLineup({ ...viewer, round: 'next' })).toBeNull();
    expect(await loadAuthorizedWaivers(viewer)).toBeNull();
    expect(mocks.matchups).not.toHaveBeenCalled();
    expect(mocks.history).not.toHaveBeenCalled();
  });

  it('answers as the routes do', async () => {
    mocks.access.mockResolvedValue({ isMember: true, memberId: 'member-1', canManage: true });
    mocks.history.mockResolvedValue({ rounds: [] });
    mocks.live.mockResolvedValue({ rounds: ['live'] });
    mocks.lineup.mockResolvedValue({ ok: true, data: { at: new Date(0), gone: undefined } });

    await loadAuthorizedMatchups({ ...viewer, round: 3, matchupId: 'm1' });
    expect(mocks.matchups).toHaveBeenCalledWith({
      ...viewer,
      round: 3,
      matchupId: 'm1',
      canManage: true,
      includeProjection: true,
    });
    expect(await loadAuthorizedStandings(viewer)).toEqual({
      rounds: ['live'],
      viewerMemberId: 'member-1',
    });
    expect(await loadAuthorizedLineup({ ...viewer, round: 'next' })).toEqual({
      at: '1970-01-01T00:00:00.000Z',
    });
  });

  it('answers the first thing the Waivers tab asks for', async () => {
    mocks.waivers.mockResolvedValue({ claims: [{ createdAt: new Date(0) }] });

    expect(await loadAuthorizedWaivers({ ...viewer, playerId: 'p1' })).toEqual({
      claims: [{ createdAt: '1970-01-01T00:00:00.000Z' }],
    });
    const [{ query, ...rest }] = mocks.waivers.mock.calls[0];
    expect(rest).toEqual(viewer);
    expect(String(query)).toBe('playersLimit=100&activityLimit=50&playerId=p1');
  });

  it('sends no players when the league is missing or the viewer is refused', async () => {
    mocks.players.mockResolvedValueOnce(null);
    expect(await loadAuthorizedPlayersPreview(viewer)).toBeNull();
    mocks.players.mockRejectedValueOnce(new Error('League membership required'));
    await expect(loadAuthorizedPlayersPreview(viewer)).rejects.toThrow('membership');
    expect(mocks.players).toHaveBeenCalledWith(viewer);
  });
});
