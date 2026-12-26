import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getAuthenticatedUserId: vi.fn(),
  getLeagueMembershipAccess: vi.fn(),
  leagueFindUnique: vi.fn(),
  leagueMemberFindFirst: vi.fn(),
  leagueRosterPlayerFindMany: vi.fn(),
  playerFindMany: vi.fn(),
  teamActionFindMany: vi.fn(),
  loadMemberClaims: vi.fn(),
  loadNoLosersClubFacts: vi.fn(),
  getTransactionWindow: vi.fn(),
}));

vi.mock('@/lib/serverAuth', () => ({ getAuthenticatedUserId: mocks.getAuthenticatedUserId }));
vi.mock('@/server/leagues/membership', () => ({
  getLeagueMembershipAccess: mocks.getLeagueMembershipAccess,
}));
vi.mock('@/lib/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }));
vi.mock('@/lib/prisma', () => ({
  prisma: {
    league: { findUnique: mocks.leagueFindUnique },
    leagueMember: { findFirst: mocks.leagueMemberFindFirst },
    leagueRosterPlayer: { findMany: mocks.leagueRosterPlayerFindMany },
    player: { findMany: mocks.playerFindMany },
    teamAction: { findMany: mocks.teamActionFindMany },
  },
}));
vi.mock('@/server/players/playerIdentityService', () => ({
  resolveCanonicalPlayerId: vi.fn(async (playerId: string) => playerId),
  resolveCanonicalPlayerIds: vi.fn(
    async (playerIds: string[]) => new Map(playerIds.map((id) => [id, id]))
  ),
}));
vi.mock('@/server/draft/readModels/draftPlayerReadModel', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/server/draft/readModels/draftPlayerReadModel')>()),
  loadDraftPlayerStatsLookup: vi.fn(async () => null),
}));
vi.mock('@/server/waivers/WaiverProcessingService', () => ({
  PrismaWaiverClaimStore: class {
    loadMemberClaims = mocks.loadMemberClaims;
    loadWaiverSettings = vi.fn(async () => ({ system: 'PRIORITY' }));
    loadRemainingFaab = vi.fn(async () => undefined);
    loadMemberWaiverPriority = vi.fn(async () => 3);
  },
}));
vi.mock('@/server/waivers/waiverActivity', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/server/waivers/waiverActivity')>()),
  loadWaiverOutcomes: vi.fn(async () => []),
}));

vi.mock('@/server/leagues/noLosersClubFacts', () => ({
  loadNoLosersClubFacts: mocks.loadNoLosersClubFacts,
}));

vi.mock('@/server/leagues/transactionWindow', () => ({
  getTransactionWindow: mocks.getTransactionWindow,
}));

import { loadDraftPlayerStatsLookup } from '@/server/draft/readModels/draftPlayerReadModel';

import { GET } from './route';

const HOLD_ENDS = new Date(Date.now() + 12 * 60 * 60 * 1000);

describe('GET /api/leagues/[id]/waivers available players', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getAuthenticatedUserId.mockResolvedValue('user-1');
    mocks.getLeagueMembershipAccess.mockResolvedValue({ isMember: true });
    mocks.getTransactionWindow.mockResolvedValue({ open: true });
    mocks.loadMemberClaims.mockResolvedValue([]);
    mocks.leagueFindUnique.mockResolvedValue({ categoriesJson: null, settings: null });
    mocks.leagueMemberFindFirst.mockResolvedValue({ id: 'member-1', teamName: 'Team One' });
    mocks.leagueRosterPlayerFindMany.mockImplementation(
      ({ where }: { where: { memberId?: string } }) =>
        Promise.resolve(where.memberId ? [] : [{ playerId: 'rostered-player' }])
    );
    mocks.playerFindMany.mockResolvedValue([
      { id: 'dropped-player', name: 'Dropped Player', club: 'SYD', position: 'MID' },
      { id: 'free-player', name: 'Free Player', club: 'CARL', position: 'FWD' },
      { id: 'rostered-player', name: 'Rostered Player', club: 'GEEL', position: 'DEF' },
    ]);
    // A drop still inside its waiver period: he is waiver-only, so the Waivers tab is where he is won.
    mocks.teamActionFindMany.mockResolvedValue([
      {
        actionType: 'DROP_PLAYER',
        details: { playerId: 'dropped-player' },
        processingAt: HOLD_ENDS,
      },
    ]);
  });

  it('lists a player under a pending drop hold, and still leaves out rostered players', async () => {
    const response = await GET(new NextRequest('http://localhost/api/leagues/league-1/waivers'), {
      params: Promise.resolve({ id: 'league-1' }),
    });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.waiverPriority).toBe(3);
    const listedIds = body.availablePlayers.map((player: { id: string }) => player.id);
    expect(listedIds).toEqual(['dropped-player', 'free-player']);
    expect(mocks.leagueRosterPlayerFindMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { leagueId: 'league-1' } })
    );
  });

  it('lists a player with no stats last and gives him no score, not an average one', async () => {
    mocks.playerFindMany.mockResolvedValue([
      { id: 'no-stats', name: 'No Stats', club: 'SYD', position: 'MID' },
      { id: 'low', name: 'Low Scorer', club: 'CARL', position: 'FWD' },
      { id: 'high', name: 'High Scorer', club: 'GEEL', position: 'DEF' },
    ]);
    const line = (goals: number) => ({
      gamesPlayed: 10,
      statsSeason: 2026,
      availableStatSeasons: [2026],
      stats: { goals },
      ratioTotals: {},
    });
    vi.mocked(loadDraftPlayerStatsLookup).mockResolvedValueOnce({
      byId: new Map([
        ['low', line(0)],
        ['high', line(4)],
      ]),
    });

    const response = await GET(new NextRequest('http://localhost/api/leagues/league-1/waivers'), {
      params: Promise.resolve({ id: 'league-1' }),
    });
    const { availablePlayers } = await response.json();

    expect(
      availablePlayers.map((player: { id: string; statlyZScore?: number }) => [
        player.id,
        player.statlyZScore,
      ])
    ).toEqual([
      ['high', 1],
      ['low', -1],
      ['no-stats', undefined],
    ]);
  });

  it('applies the position and order asked for, and counts the whole pool', async () => {
    const response = await GET(
      new NextRequest(
        'http://localhost/api/leagues/league-1/waivers?playersPosition=fwd&playersSort=name'
      ),
      { params: Promise.resolve({ id: 'league-1' }) }
    );
    const body = await response.json();

    expect(body.availablePlayers.map((player: { id: string }) => player.id)).toEqual([
      'free-player',
    ]);
    expect(body.playerPool).toEqual({ total: 1, poolSize: 2, positions: ['FWD', 'MID'] });
  });

  it('dates a claim by the earliest claim on the player, and gives no date once it has passed', async () => {
    const claim = (id: string, playerId: string, status = 'PENDING') => ({
      id,
      userId: 'user-1',
      teamId: 'member-1',
      playerId,
      priority: 1,
      status,
      createdAt: new Date('2099-12-25T09:00:00Z'),
      processingAt: new Date('2099-12-26T09:00:00Z'),
    });
    mocks.loadMemberClaims.mockResolvedValue([
      claim('contested', 'free-player'),
      claim('held-over', 'dropped-player'),
      claim('won', 'free-player', 'SUCCESSFUL'),
    ]);
    const pending = (playerId: string, processingAt: string) => ({
      actionType: 'WAIVER_CLAIM',
      details: { playerId },
      processingAt: new Date(processingAt),
    });
    mocks.teamActionFindMany.mockResolvedValue([
      pending('dropped-player', '2026-01-01T00:00:00Z'),
      // A rival's claim, due at 5 am Melbourne on 26 December: every claim on him settles then.
      pending('free-player', '2099-12-25T18:00:00Z'),
      pending('free-player', '2099-12-26T09:00:00Z'),
    ]);

    const response = await GET(new NextRequest('http://localhost/api/leagues/league-1/waivers'), {
      params: Promise.resolve({ id: 'league-1' }),
    });
    const { claims } = await response.json();

    expect(
      claims.map((row: { id: string; settlesAt?: string }) => [row.id, row.settlesAt])
    ).toEqual([
      ['contested', '2099-12-25T19:00:00.000Z'],
      ['held-over', undefined],
      ['won', undefined],
    ]);
  });

  it('still loads the claims when their decision days cannot be read', async () => {
    mocks.loadMemberClaims.mockResolvedValue([
      {
        id: 'claim-1',
        userId: 'user-1',
        teamId: 'member-1',
        playerId: 'free-player',
        priority: 1,
        status: 'PENDING',
        createdAt: new Date(),
      },
    ]);
    mocks.teamActionFindMany.mockImplementation(({ where }: { where: { actionType?: string } }) =>
      where.actionType === 'WAIVER_CLAIM' ? Promise.reject(new Error('down')) : Promise.resolve([])
    );

    const response = await GET(new NextRequest('http://localhost/api/leagues/league-1/waivers'), {
      params: Promise.resolve({ id: 'league-1' }),
    });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.claims).toHaveLength(1);
    expect(body.claims[0]).not.toHaveProperty('settlesAt');
  });

  it('does not load player stats when no players are asked for', async () => {
    vi.mocked(loadDraftPlayerStatsLookup).mockClear();

    const response = await GET(
      new NextRequest('http://localhost/api/leagues/league-1/waivers?playersLimit=0'),
      { params: Promise.resolve({ id: 'league-1' }) }
    );

    expect(response.status).toBe(200);
    expect((await response.json()).availablePlayers).toEqual([]);
    expect(loadDraftPlayerStatsLookup).not.toHaveBeenCalled();
  });

  it('says why adds and claims are closed for this member, and says nothing while they are open', async () => {
    const get = () =>
      GET(new NextRequest('http://localhost/api/leagues/league-1/waivers'), {
        params: Promise.resolve({ id: 'league-1' }),
      }).then((response) => response.json());

    expect(await get()).not.toHaveProperty('closedReason');

    const reason =
      'This season is over. Adds, drops, waiver claims and trades open again next season.';
    mocks.getTransactionWindow.mockResolvedValue({ open: false, code: 'SEASON_COMPLETE', reason });
    expect(await get()).toMatchObject({ closedReason: reason });
    expect(mocks.getTransactionWindow).toHaveBeenLastCalledWith('league-1', expect.anything(), {
      memberId: 'member-1',
    });
  });

  it('adds club facts to each free agent in a No Losers league, and only there (BR-42)', async () => {
    const fact = {
      record: { wins: 8, losses: 3, draws: 0 },
      next: { aflRound: 5, opponent: 'Hawthorn', isHome: true, bye: false },
    };
    mocks.loadNoLosersClubFacts.mockResolvedValue({ 'free-player': fact });
    const get = () =>
      GET(new NextRequest('http://localhost/api/leagues/league-1/waivers'), {
        params: Promise.resolve({ id: 'league-1' }),
      }).then((response) => response.json());

    const standard = await get();
    expect(mocks.loadNoLosersClubFacts).not.toHaveBeenCalled();
    expect(standard.availablePlayers.some((player: object) => 'noLosersClub' in player)).toBe(
      false
    );

    mocks.leagueFindUnique.mockResolvedValue({
      categoriesJson: null,
      settings: { categoryDirectionsJson: null, leagueFormat: 'NO_LOSERS' },
    });
    const noLosers = await get();
    expect(
      noLosers.availablePlayers.map((player: { id: string; noLosersClub?: unknown }) => [
        player.id,
        player.noLosersClub,
      ])
    ).toEqual([
      ['dropped-player', undefined],
      ['free-player', fact],
    ]);
  });
});
