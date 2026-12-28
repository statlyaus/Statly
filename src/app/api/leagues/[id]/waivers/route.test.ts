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
  loadDraftPoolIntelligence: vi.fn(),
  loadLatestMatchedInjuriesWithMeta: vi.fn(),
  loadTeamCategoryProfile: vi.fn(),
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

vi.mock('@/server/players/draftPoolIntelligence', () => ({
  loadDraftPoolIntelligence: mocks.loadDraftPoolIntelligence,
}));

vi.mock('@/server/leagues/leaguePlayerResearchReadModel', () => ({
  loadLatestMatchedInjuriesWithMeta: mocks.loadLatestMatchedInjuriesWithMeta,
}));

vi.mock('@/server/leagues/teamCategoryProfile', () => ({
  loadTeamCategoryProfile: mocks.loadTeamCategoryProfile,
}));

import { loadDraftPlayerStatsLookup } from '@/server/draft/readModels/draftPlayerReadModel';

import { GET } from './route';

const HOLD_ENDS = new Date(Date.now() + 12 * 60 * 60 * 1000);

describe('GET /api/leagues/[id]/waivers available players', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getAuthenticatedUserId.mockResolvedValue('user-1');
    mocks.getLeagueMembershipAccess.mockResolvedValue({ isMember: true, memberId: 'member-1' });
    mocks.getTransactionWindow.mockResolvedValue({ open: true });
    mocks.loadMemberClaims.mockResolvedValue([]);
    mocks.loadDraftPoolIntelligence.mockResolvedValue({
      adpByPlayerId: new Map(),
      rosteredPctByPlayerId: new Map(),
      byeRoundsByClub: new Map(),
    });
    mocks.loadLatestMatchedInjuriesWithMeta.mockResolvedValue({
      byPlayerId: new Map(),
      detailsByPlayerId: new Map(),
      confirmedAt: null,
    });
    mocks.loadTeamCategoryProfile.mockResolvedValue(null);
    mocks.leagueFindUnique.mockResolvedValue({ categoriesJson: null, settings: null });
    mocks.leagueMemberFindFirst.mockResolvedValue({ teamName: 'Team One' });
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

  it('enriches available players with rostered %, injuries, team weak categories, and drop-player stats', async () => {
    mocks.leagueFindUnique.mockResolvedValue({
      categoriesJson: ['goals', 'tackles', 'turnovers'],
      activeSeason: { year: 2026 },
      settings: {
        categoryDirectionsJson: { turnovers: 'LOW_WINS' },
        leagueFormat: 'STANDARD',
      },
    });
    mocks.leagueRosterPlayerFindMany.mockImplementation(
      ({ where }: { where: { memberId?: string } }) =>
        Promise.resolve(
          where.memberId
            ? [
                {
                  playerId: 'rostered-player',
                  benchPosition: 1,
                  createdAt: new Date('2026-03-01T00:00:00Z'),
                  updatedAt: new Date('2026-03-01T00:00:00Z'),
                },
              ]
            : [{ playerId: 'rostered-player' }]
        )
    );
    const statLine = (goals: number, tackles: number, turnovers: number, gamesPlayed = 8) => ({
      gamesPlayed,
      statsSeason: 2026,
      availableStatSeasons: [2026],
      stats: { goals, tackles, turnovers },
      ratioTotals: {},
    });
    vi.mocked(loadDraftPlayerStatsLookup).mockResolvedValueOnce({
      byId: new Map([
        ['dropped-player', statLine(0.5, 7.2, 2.0, 10)],
        ['free-player', statLine(2.4, 2.8, 4.1, 4)],
        ['rostered-player', statLine(0.8, 3.5, 3.0, 9)],
      ]),
    });
    mocks.loadDraftPoolIntelligence.mockResolvedValueOnce({
      adpByPlayerId: new Map(),
      rosteredPctByPlayerId: new Map([
        ['dropped-player', 72],
        ['free-player', 19],
      ]),
      byeRoundsByClub: new Map(),
    });
    mocks.loadLatestMatchedInjuriesWithMeta.mockResolvedValueOnce({
      byPlayerId: new Map([['dropped-player', 'questionable']]),
      detailsByPlayerId: new Map([
        ['dropped-player', { status: 'questionable', detail: 'Hamstring', returnLabel: 'Test' }],
      ]),
      confirmedAt: new Date('2026-06-01T00:00:00Z'),
    });
    mocks.loadTeamCategoryProfile.mockResolvedValueOnce({
      memberId: 'member-1',
      teamName: 'Team One',
      roundsPlayed: 5,
      teamCount: 8,
      categories: [
        { key: 'goals', label: 'Goals', average: 14, leagueAverage: 11, rank: 1, lowWins: false },
        {
          key: 'tackles',
          label: 'Tackles',
          average: 42,
          leagueAverage: 55,
          rank: 8,
          lowWins: false,
        },
        {
          key: 'turnovers',
          label: 'Turnovers',
          average: 38,
          leagueAverage: 30,
          rank: 7,
          lowWins: true,
        },
      ],
    });

    const response = await GET(
      new NextRequest(
        'http://localhost/api/leagues/league-1/waivers?playersSort=needFit&playersFocus=tackles,turnovers'
      ),
      { params: Promise.resolve({ id: 'league-1' }) }
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.categoryDirections).toEqual({
      goals: 'HIGH_WINS',
      tackles: 'HIGH_WINS',
      turnovers: 'LOW_WINS',
    });
    expect(body.teamCategoryProfile).toMatchObject({
      roundsPlayed: 5,
      teamCount: 8,
      weakCategories: ['tackles', 'turnovers'],
    });
    // Focusing tackles + turnovers ranks dropped-player (7.2 T, 2.0 TO) ahead of free-player (2.8 T, 4.1 TO).
    expect(body.availablePlayers.map((p: { id: string }) => p.id)).toEqual([
      'dropped-player',
      'free-player',
    ]);
    expect(body.availablePlayers[0]).toMatchObject({
      id: 'dropped-player',
      rosteredPct: 72,
      ownership: 72,
      injuryStatus: 'questionable',
      injuryDetail: 'Hamstring',
      injuryReturn: 'Test',
      waiverOnly: true,
    });
    // Rostered drop candidate in playersIndex carries stats & Z-score for Add vs Drop comparison.
    expect(body.playersIndex['rostered-player']).toMatchObject({
      id: 'rostered-player',
      gamesPlayed: 9,
      stats: { goals: 0.8, tackles: 3.5, turnovers: 3 },
    });
    expect(typeof body.playersIndex['rostered-player'].statlyZScore).toBe('number');
  });

  it('filters the whole pool by availability and minimum games before paging', async () => {
    const statLine = (gamesPlayed: number) => ({
      gamesPlayed,
      statsSeason: 2026,
      availableStatSeasons: [2026],
      stats: { goals: 1.5 },
      ratioTotals: {},
    });
    vi.mocked(loadDraftPlayerStatsLookup).mockResolvedValue({
      byId: new Map([
        ['dropped-player', statLine(10)],
        ['free-player', statLine(4)],
      ]),
    });

    const freeOnly = await GET(
      new NextRequest(
        'http://localhost/api/leagues/league-1/waivers?playersAvailability=FREE_AGENT&playersMinGames=3'
      ),
      { params: Promise.resolve({ id: 'league-1' }) }
    ).then((r) => r.json());

    expect(freeOnly.availablePlayers.map((p: { id: string }) => p.id)).toEqual(['free-player']);
    expect(freeOnly.playerPool.total).toBe(1);
    expect(freeOnly.playerPool.poolSize).toBe(2);
  });
});
