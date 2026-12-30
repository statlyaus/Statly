import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  listPoolPlayers: vi.fn(),
  listStatSeasons: vi.fn(),
}));
const viewer = vi.hoisted(() => ({
  userId: vi.fn(),
  leagues: vi.fn(),
  choose: vi.fn(),
  ownership: vi.fn(),
}));

vi.mock('next/cache', () => ({ unstable_cache: (fn: unknown) => fn }));
vi.mock('@/server/players/playerPoolReadModel', () => mocks);
vi.mock('@/lib/serverAuth', () => ({ getAuthenticatedUserIdFromServerContext: viewer.userId }));
vi.mock('@/server/leagues/memberLeagueOptions', () => ({
  loadMemberLeagueOptions: viewer.leagues,
}));
vi.mock('@/server/leagues/chooseMemberLeague', () => ({ chooseMemberLeague: viewer.choose }));
vi.mock('@/server/players/leaguePlayers', () => ({ loadLeagueOwnership: viewer.ownership }));
vi.mock('@/app/(app)/players/PlayersPageClient', () => ({ default: () => null }));

import PlayersPageServer, { pickStatsSeason } from '@/app/(app)/players/PlayersPageServer';

describe('pickStatsSeason', () => {
  it('keeps a requested season that has stats and falls back to the latest otherwise', () => {
    expect(pickStatsSeason('2025', [2026, 2025])).toBe(2025);
    expect(pickStatsSeason('2019', [2026, 2025])).toBe(2026);
    expect(pickStatsSeason(undefined, [2026, 2025])).toBe(2026);
    expect(pickStatsSeason('2026', [])).toBeNull();
  });
});

describe('PlayersPageServer', () => {
  beforeEach(() => {
    mocks.listPoolPlayers.mockReset().mockResolvedValue([{ id: 'cuid-1', name: 'A' }]);
    mocks.listStatSeasons.mockReset().mockResolvedValue([2026, 2025]);
    viewer.userId.mockReset().mockResolvedValue('user-1');
    viewer.leagues.mockReset().mockResolvedValue([]);
    viewer.choose.mockReset().mockResolvedValue(null);
    viewer.ownership.mockReset();
  });

  describe('who has each player', () => {
    const leagues = [
      { id: 'league-1', name: 'Footy', inSeason: true },
      { id: 'league-2', name: 'Other', inSeason: false },
    ];
    const statuses = { 'cuid-1': { kind: 'yours' } };
    beforeEach(() => {
      viewer.leagues.mockResolvedValue(leagues);
      viewer.choose.mockResolvedValue(leagues[1]);
      viewer.ownership.mockResolvedValue({ open: true, statuses });
    });

    it('reads it in the league chosen from the leagues of the viewer', async () => {
      const element = await PlayersPageServer({ league: 'league-2' });

      expect(viewer.leagues).toHaveBeenCalledWith('user-1');
      expect(viewer.choose).toHaveBeenCalledWith(leagues, 'league-2');
      expect(viewer.ownership).toHaveBeenCalledWith('league-2', 'user-1', ['cuid-1']);
      expect(element.props.league).toEqual({
        id: 'league-2',
        name: 'Other',
        options: [
          { id: 'league-1', name: 'Footy' },
          { id: 'league-2', name: 'Other' },
        ],
        open: true,
        statuses,
      });
    });

    it('never calls a player from a past season a free agent', async () => {
      const element = await PlayersPageServer({ season: '2025' });
      expect(element.props.league).toMatchObject({ open: false, statuses });
    });

    it('keeps the players and says so when it cannot be read', async () => {
      viewer.ownership.mockRejectedValue(new Error('database down'));
      const element = await PlayersPageServer({});
      expect(element.props).toMatchObject({ players: [{ id: 'cuid-1' }], league: 'failed' });
    });

    it('is left out for a viewer in no league', async () => {
      viewer.choose.mockResolvedValue(null);
      const element = await PlayersPageServer({});
      expect(element.props.league).toBeNull();
      expect(viewer.ownership).not.toHaveBeenCalled();
    });
  });

  it('lists the Prisma pool for the picked season and passes the seasons on', async () => {
    const element = await PlayersPageServer({ season: '2025' });

    // A past season lists who played it, active or not.
    expect(mocks.listPoolPlayers).toHaveBeenCalledWith({ season: 2025, playedOnly: true });
    expect(element.props).toMatchObject({
      players: [{ id: 'cuid-1' }],
      seasons: [2026, 2025],
      season: 2025,
    });
  });

  it('sends the browser only what the table shows', async () => {
    const recorded = {
      games: 3,
      dataThrough: null,
      stats: { goals: 4, tackles: 9, kicks: 30 },
      rawTotals: { goals: 4, tackles: 9, kicks: 30 },
      basisByStat: { goals: 'TOTAL', tackles: 'TOTAL', kicks: 'TOTAL' },
    };
    mocks.listPoolPlayers.mockResolvedValue([
      {
        id: 'cuid-1',
        name: 'A',
        team: 'Carlton',
        position: 'MID',
        previousPosition: null,
        games: 3,
        stats: recorded.stats,
        statsBySeason: { '2026': recorded },
        statsSeason: 2026,
        availableStatSeasons: [2026],
      },
    ]);
    const element = await PlayersPageServer({});

    expect(element.props.players).toEqual([
      {
        id: 'cuid-1',
        name: 'A',
        team: 'Carlton',
        position: 'MID',
        games: 3,
        averages: [1.333333, null, null, null, null, 3, null, null, null],
      },
    ]);
  });

  it('lists the active pool for the latest season', async () => {
    await PlayersPageServer({});
    expect(mocks.listPoolPlayers).toHaveBeenCalledWith({ season: 2026, playedOnly: false });
  });

  it('lists the pool without stats before any season is filled', async () => {
    mocks.listStatSeasons.mockResolvedValue([]);
    const element = await PlayersPageServer({});

    expect(mocks.listPoolPlayers).toHaveBeenCalledWith({ season: null, playedOnly: false });
    expect(element.props).toMatchObject({ seasons: [], season: null });
  });
});
