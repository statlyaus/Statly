import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  membership: vi.fn(),
  leagueFindUnique: vi.fn(),
  rosterFindMany: vi.fn(),
  keeperFindMany: vi.fn(),
  rosterCount: vi.fn(),
  draftFindFirst: vi.fn(),
  playerFindMany: vi.fn(),
  playerFindUnique: vi.fn(),
  seasonGroupBy: vi.fn(),
  teamActionFindMany: vi.fn(),
  transactionWindow: vi.fn(),
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    league: { findUnique: mocks.leagueFindUnique },
    leagueRosterPlayer: { findMany: mocks.rosterFindMany, count: mocks.rosterCount },
    leagueKeeper: { findMany: mocks.keeperFindMany },
    draft: { findFirst: mocks.draftFindFirst },
    player: { findMany: mocks.playerFindMany, findUnique: mocks.playerFindUnique },
    playerSeasonStat: { groupBy: mocks.seasonGroupBy },
    teamAction: { findMany: mocks.teamActionFindMany },
  },
}));
vi.mock('@/server/leagues/membership', () => ({ getLeagueMembershipAccess: mocks.membership }));
vi.mock('@/server/leagues/transactionWindow', () => ({
  getTransactionWindow: mocks.transactionWindow,
}));
vi.mock('@/server/players/playerIdentityService', () => ({
  resolveCanonicalPlayerId: vi.fn(async (id: string) => (id === 'nobody' ? null : id)),
}));

import { loadLeagueOwnership, loadLeaguePlayer, loadLeaguePlayers } from './leaguePlayers';

const season = (goals: number, clangers: number, year = 2026) => ({
  season: year,
  games: 10,
  totalsJson: { goals, clangers },
  gamesByStatJson: { goals: 10, clangers: 10 },
});
const POOL = [
  {
    id: 'free',
    name: 'Free Agent',
    club: 'Carlton',
    position: 'FWD',
    seasonStats: [season(30, 20)],
  },
  { id: 'held', name: 'Held Over', club: 'Sydney', position: 'MID', seasonStats: [season(10, 10)] },
  {
    id: 'mine',
    name: 'My Player',
    club: 'Geelong',
    position: 'DEF/MID',
    seasonStats: [season(20, 40)],
  },
  { id: 'new', name: 'New Kid', club: 'Carlton', position: 'DEF', seasonStats: [] },
  {
    id: 'theirs',
    name: 'Their Player',
    club: 'Essendon',
    position: 'RUC',
    seasonStats: [season(5, 5)],
  },
];
const HOLD_DUE = new Date('2099-10-03T09:30:00.000Z');
const ids = (page: { players: Array<{ id: string }> }) => page.players.map((player) => player.id);

describe('league players', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.membership.mockResolvedValue({ isMember: true, memberId: 'member-1' });
    mocks.leagueFindUnique.mockResolvedValue({
      categoriesJson: ['goals', 'clangers'],
      settings: {
        categoryDirectionsJson: { clangers: 'LOW_WINS' },
        rosterSize: 3,
        benchSize: 1,
      },
    });
    mocks.transactionWindow.mockResolvedValue({ open: true });
    mocks.seasonGroupBy.mockResolvedValue([{ season: 2026 }, { season: 2025 }]);
    mocks.playerFindMany.mockResolvedValue(POOL);
    mocks.rosterFindMany.mockResolvedValue([
      { playerId: 'mine', memberId: 'member-1', member: { teamName: 'Mine FC' } },
      { playerId: 'theirs', memberId: 'member-2', member: { teamName: 'Rivals' } },
    ]);
    mocks.keeperFindMany.mockResolvedValue([]);
    mocks.rosterCount.mockResolvedValue(4);
    mocks.draftFindFirst.mockResolvedValue({ status: 'COMPLETED', picks: [] });
    mocks.teamActionFindMany.mockResolvedValue([
      {
        leagueId: 'league-1',
        actionType: 'DROP_PLAYER',
        details: { playerId: 'held' },
        processingAt: HOLD_DUE,
      },
    ]);
  });

  it('refuses anyone outside the league before reading a roster', async () => {
    mocks.membership.mockResolvedValue({ isMember: false });

    await expect(loadLeaguePlayers('league-1', 'stranger')).rejects.toMatchObject({ status: 403 });
    await expect(loadLeaguePlayer('league-1', 'stranger', 'free')).rejects.toMatchObject({
      status: 403,
    });
    expect(mocks.rosterFindMany).not.toHaveBeenCalled();
    expect(mocks.playerFindMany).not.toHaveBeenCalled();
  });

  it('says who has each player, reading this league and its active season only', async () => {
    const page = await loadLeaguePlayers('league-1', 'user-1', { sort: 'name' });

    expect(Object.fromEntries(page.players.map((row) => [row.id, row.status]))).toEqual({
      free: { kind: 'free_agent' },
      held: { kind: 'waivers', decidedAt: '2099-10-03T19:00:00.000Z' },
      mine: { kind: 'yours' },
      new: { kind: 'free_agent' },
      theirs: { kind: 'owned', memberId: 'member-2', teamName: 'Rivals' },
    });
    expect(mocks.rosterFindMany.mock.calls[0]?.[0].where.leagueId).toBe('league-1');
    expect(mocks.draftFindFirst.mock.calls[0]?.[0].where).toMatchObject({
      leagueId: 'league-1',
      season: { activeForLeague: { is: { id: 'league-1' } } },
    });
    expect(mocks.teamActionFindMany.mock.calls[0]?.[0].where).toMatchObject({
      leagueId: { in: ['league-1'] },
      season: { activeForLeague: { isNot: null } },
    });
  });

  it('lists only the players somebody has or who are on waivers, to members only', async () => {
    const all = POOL.map((player) => player.id);
    await expect(loadLeagueOwnership('league-1', 'user-1', all)).resolves.toEqual({
      open: true,
      statuses: {
        held: { kind: 'waivers', decidedAt: '2099-10-03T19:00:00.000Z' },
        mine: { kind: 'yours' },
        theirs: { kind: 'owned', memberId: 'member-2', teamName: 'Rivals' },
      },
    });

    mocks.transactionWindow.mockResolvedValue({ open: false, reason: 'Draft first.' });
    await expect(loadLeagueOwnership('league-1', 'user-1', all)).resolves.toMatchObject({
      open: false,
    });

    mocks.rosterFindMany.mockClear();
    mocks.membership.mockResolvedValue({ isMember: false });
    await expect(loadLeagueOwnership('league-1', 'stranger', all)).rejects.toMatchObject({
      status: 403,
    });
    expect(mocks.rosterFindMany).not.toHaveBeenCalled();
  });

  it('counts a pick as owned while the draft runs, and not after it', async () => {
    const picks = [{ playerId: 'free', memberId: 'member-2', member: { teamName: 'Rivals' } }];
    mocks.draftFindFirst.mockResolvedValue({ status: 'IN_PROGRESS', picks });
    const during = await loadLeaguePlayers('league-1', 'user-1', { availability: 'owned' });
    mocks.draftFindFirst.mockResolvedValue({ status: 'COMPLETED', picks });
    const after = await loadLeaguePlayers('league-1', 'user-1', { availability: 'owned' });

    expect(ids(during)).toContain('free');
    expect(ids(after).sort()).toEqual(['mine', 'theirs']);
  });

  it('counts a kept player as owned before the draft', async () => {
    mocks.keeperFindMany.mockResolvedValue([
      {
        playerId: 'free',
        memberId: 'member-2',
        member: { teamName: 'Rivals' },
        league: { settings: { leagueFormat: 'STANDARD', bloodsuckerMemberId: null } },
      },
    ]);
    const page = await loadLeaguePlayers('league-1', 'user-1', { availability: 'owned' });

    expect(page.players.find((player) => player.id === 'free')?.status).toEqual({
      kind: 'owned',
      memberId: 'member-2',
      teamName: 'Rivals',
    });
  });

  it('filters by availability, position and words, and pages what is left', async () => {
    const load = (query: Parameters<typeof loadLeaguePlayers>[2]) =>
      loadLeaguePlayers('league-1', 'user-1', { sort: 'name', ...query });

    expect(ids(await load({ availability: 'free_agent' }))).toEqual(['free', 'new']);
    expect(ids(await load({ availability: 'waivers' }))).toEqual(['held']);
    expect(ids(await load({ position: 'DEF' }))).toEqual(['mine', 'new']);
    expect(ids(await load({ search: 'carl' }))).toEqual(['free', 'new']);

    const first = await load({ limit: 2 });
    expect(first).toMatchObject({ total: 5, nextOffset: 2 });
    const last = await load({ limit: 2, offset: 4 });
    expect(ids(last)).toEqual(['theirs']);
    expect(last.nextOffset).toBeNull();
  });

  it('sorts a category best first in the league’s own direction, unrecorded stats last', async () => {
    const sorted = async (sort: string) =>
      ids(await loadLeaguePlayers('league-1', 'user-1', { sort }));

    expect(await sorted('goals')).toEqual(['free', 'mine', 'held', 'theirs', 'new']);
    expect(await sorted('clangers')).toEqual(['theirs', 'held', 'free', 'mine', 'new']);
    // The overall order never puts someone with no matches first.
    expect((await sorted('value')).at(-1)).toBe('new');
  });

  it('gives per-game averages in the league’s categories', async () => {
    const page = await loadLeaguePlayers('league-1', 'user-1', { search: 'Free Agent' });

    expect(page.columns.map((column) => column.key)).toEqual(['goals', 'clangers']);
    expect(page.players[0]).toMatchObject({
      gamesPlayed: 10,
      averages: { goals: 3, clangers: 2 },
    });
  });

  it('ignores waiver holds for the Bloodsucker inside its window', async () => {
    mocks.transactionWindow.mockResolvedValue({ open: true, bloodsuckerExclusive: true });

    const page = await loadLeaguePlayers('league-1', 'user-1', { availability: 'waivers' });

    expect(page.total).toBe(0);
  });

  it('answers one player with every season, their status and the caller’s roster room', async () => {
    mocks.playerFindUnique.mockResolvedValue({
      ...POOL[1],
      seasonStats: [season(8, 10, 2025), season(10, 10)],
    });
    mocks.transactionWindow.mockResolvedValue({ open: false, reason: 'Season over.' });

    const player = await loadLeaguePlayer('league-1', 'user-1', 'held');

    expect(player).toMatchObject({
      name: 'Held Over',
      status: { kind: 'waivers' },
      yourRoster: { count: 4, capacity: 4 },
      closedReason: 'Season over.',
    });
    expect(player.seasons).toEqual([
      { season: 2026, gamesPlayed: 10, averages: { goals: 1, clangers: 1 } },
      { season: 2025, gamesPlayed: 10, averages: { goals: 0.8, clangers: 1 } },
    ]);
    expect(mocks.rosterCount).toHaveBeenCalledWith({
      where: { leagueId: 'league-1', memberId: 'member-1' },
    });
  });

  it('answers 404 for a player Statly does not have', async () => {
    await expect(loadLeaguePlayer('league-1', 'user-1', 'nobody')).rejects.toMatchObject({
      status: 404,
    });
  });
});
