import type { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { REAL_DATA_NINE_CATEGORY_PRESET } from '@/types/fantasyCategories';
import type { FantasyCategoryKey } from '@/types/fantasyCategories';

const prismaMocks = vi.hoisted(() => ({
  pick: {
    findFirst: vi.fn(),
    groupBy: vi.fn(),
  },
  draft: {
    findUnique: vi.fn(),
    findMany: vi.fn(),
  },
  leagueRosterPlayer: {
    groupBy: vi.fn(),
  },
  aflMatch: {
    findMany: vi.fn(),
  },
  injuryListSnapshot: {
    findFirst: vi.fn(),
  },
  player: {
    findMany: vi.fn(),
  },
}));

const readinessMocks = vi.hoisted(() => ({
  getLeagueDraftOperationalReadiness: vi.fn(),
}));

const dataMocks = vi.hoisted(() => ({
  getPlayers: vi.fn(),
}));

vi.mock('@/lib/prisma', () => ({
  prisma: prismaMocks,
}));

vi.mock('@/server/draft/services/DraftReadinessService', () => readinessMocks);

vi.mock('@/server/players/playerPoolReadModel', () => ({
  listSeasonStatPlayers: dataMocks.getPlayers,
  listStatSeasons: async () => [2026],
}));

vi.mock('@/lib/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

const authMocks = vi.hoisted(() => ({
  getAuthenticatedUserId: vi.fn(),
}));

const membershipMocks = vi.hoisted(() => ({
  getDraftMembershipAccess: vi.fn(),
}));

vi.mock('@/lib/serverAuth', () => authMocks);

vi.mock('@/server/leagues/membership', () => membershipMocks);

import { GET } from '@/app/api/drafts/[id]/players/route';

function request(path = '/api/drafts/cmq29ngg50004ux5s39ya2azu/players?page=1&pageSize=2') {
  return new Request(`https://statly.test${path}`) as NextRequest;
}

describe('draft players read model route', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    authMocks.getAuthenticatedUserId.mockResolvedValue('user-1');
    membershipMocks.getDraftMembershipAccess.mockResolvedValue({
      leagueId: 'league-1',
      userId: 'user-1',
      isMember: true,
      canManage: false,
    });

    prismaMocks.pick.findFirst.mockResolvedValue(null);
    prismaMocks.pick.groupBy.mockResolvedValue([]);
    prismaMocks.draft.findMany.mockResolvedValue([]);
    prismaMocks.leagueRosterPlayer.groupBy.mockResolvedValue([]);
    prismaMocks.aflMatch.findMany.mockResolvedValue([]);
    prismaMocks.injuryListSnapshot.findFirst.mockResolvedValue(null);
    prismaMocks.draft.findUnique.mockResolvedValue({
      id: 'cmq29ngg50004ux5s39ya2azu',
      createdAt: new Date('2026-06-06T10:00:00.000Z'),
      startedAt: null,
      completedAt: null,
      leagueId: 'league-1',
      season: { year: 2027 },
      league: {
        categoriesJson: [...REAL_DATA_NINE_CATEGORY_PRESET],
      },
    });
    prismaMocks.player.findMany.mockResolvedValue([
      {
        id: 'caleb_daniel',
        name: 'Caleb Daniel',
        position: 'DEF',
        club: 'North Melbourne',
        active: true,
      },
      {
        id: 'unknown_player',
        name: 'Unknown Player',
        position: 'MID',
        club: 'Adelaide',
        active: true,
      },
    ]);
    readinessMocks.getLeagueDraftOperationalReadiness.mockResolvedValue({
      leagueId: 'league-1',
      status: 'room_open',
      playerPool: { availableCount: 2, hasPlayers: true },
    });
    dataMocks.getPlayers.mockResolvedValue([
      {
        id: 'caleb_daniel',
        name: 'Caleb Daniel',
        team: 'North Melbourne',
        position: 'DEF',
        games: 22,
        statsSeason: 2026,
        availableStatSeasons: [2026, 2025],
        statsBySeason: {
          '2026': {
            games: 22,
            dataThrough: '2026-09-01',
            stats: {
              kicks: 220,
              handballs: 176,
              marks: 132,
              tackles: 88,
              goals: 11,
              hitouts: 0,
              clearances: 44,
              inside50s: 66,
              rebound50s: 55,
              clangers: 33,
              contestedPossessions: 110,
              uncontestedPossessions: 286,
              freesFor: 22,
              freesAgainst: 11,
              onePercenters: 44,
              goalAssists: 22,
              timeOnGroundPct: 84,
              disposals: 385,
              disposalEffPct: 80,
              turnovers: 44,
              intercepts: 66,
              metresGained: 6600,
              contestedMarks: 22,
              effectiveDisposals: 308,
              scoreInvolvements: 99,
              aflFantasy: 1980,
            },
            basisByStat: {
              kicks: 'TOTAL',
              handballs: 'TOTAL',
              marks: 'TOTAL',
              tackles: 'TOTAL',
              goals: 'TOTAL',
              hitouts: 'TOTAL',
              clearances: 'TOTAL',
              inside50s: 'TOTAL',
              rebound50s: 'TOTAL',
              clangers: 'TOTAL',
              contestedPossessions: 'TOTAL',
              uncontestedPossessions: 'TOTAL',
              freesFor: 'TOTAL',
              freesAgainst: 'TOTAL',
              onePercenters: 'TOTAL',
              goalAssists: 'TOTAL',
              timeOnGroundPct: 'PER_GAME',
              disposals: 'TOTAL',
              disposalEffPct: 'PER_GAME',
              turnovers: 'TOTAL',
              intercepts: 'TOTAL',
              metresGained: 'TOTAL',
              contestedMarks: 'TOTAL',
              effectiveDisposals: 'TOTAL',
              scoreInvolvements: 'TOTAL',
              aflFantasy: 'TOTAL',
            },
          },
        },
        stats: {},
      },
    ]);
  });

  it('refuses an unauthenticated caller', async () => {
    authMocks.getAuthenticatedUserId.mockResolvedValue(null);

    const response = await GET(request(), {
      params: Promise.resolve({ id: 'cmq29ngg50004ux5s39ya2azu' }),
    });

    expect(response.status).toBe(401);
  });

  it('refuses a caller who is not a member of the draft league', async () => {
    authMocks.getAuthenticatedUserId.mockResolvedValue('outsider');
    membershipMocks.getDraftMembershipAccess.mockResolvedValue({
      leagueId: 'league-1',
      userId: 'outsider',
      isMember: false,
      canManage: false,
    });

    const response = await GET(request(), {
      params: Promise.resolve({ id: 'cmq29ngg50004ux5s39ya2azu' }),
    });

    expect(response.status).toBe(403);
  });

  it('returns selected league categories and stat-enriched available players', async () => {
    const response = await GET(request(), {
      params: Promise.resolve({ id: 'cmq29ngg50004ux5s39ya2azu' }),
    });

    expect(response.status).toBe(200);
    const body = await response.json();

    expect(body.data.selectedCategories).toEqual([...REAL_DATA_NINE_CATEGORY_PRESET]);
    // The season being drafted, so the room can say 2026 was last year.
    expect(body.data.seasonYear).toBe(2027);
    expect(body.data.statSeason).toBe(2026);
    expect(body.data.statSeasons).toEqual([2026]);
    const [calebDaniel, unknownPlayer] = body.data.players;

    expect(body.data.players[0]).toMatchObject({
      id: 'caleb_daniel',
      name: 'Caleb Daniel',
      position: 'DEF',
      club: 'North Melbourne',
      isAvailable: true,
      gamesPlayed: 22,
      avgPoints: 90,
      averagePoints: 90,
      statlyZScore: expect.any(Number),
      stats: {
        goals: 0.5,
        tackles: 4,
        inside50s: 3,
        intercepts: 3,
        contestedMarks: 1,
        rebound50s: 2.5,
        contestedPossessions: 5,
        effectiveDisposals: 14,
        scoreInvolvements: 4.5,
      },
    });
    expect(calebDaniel).not.toHaveProperty('statsTotal');
    expect(calebDaniel.statlyZBreakdown).toHaveLength(REAL_DATA_NINE_CATEGORY_PRESET.length);
    expect(
      calebDaniel.statlyZBreakdown.map((entry: { category: FantasyCategoryKey }) => entry.category)
    ).toEqual([...REAL_DATA_NINE_CATEGORY_PRESET]);
    expect(calebDaniel.statlyZBreakdown).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ category: 'goals', value: 0.5, zScore: 0 }),
        expect.objectContaining({ category: 'tackles', value: 4, zScore: 0 }),
        expect.objectContaining({ category: 'metresGained', value: 300, zScore: 0 }),
      ])
    );
    expect(calebDaniel.timeOnGroundPct).toBe(84);
    expect(calebDaniel.recentSeasons?.[0]?.timeOnGroundPct).toBe(84);
    expect(calebDaniel.statlyZMissingCategories).toEqual([]);
    expect(body.data.players[1]).toMatchObject({
      id: 'unknown_player',
      name: 'Unknown Player',
      position: 'MID',
      club: 'Adelaide',
      isAvailable: true,
      statlyZScore: expect.any(Number),
    });
    expect(unknownPlayer.statlyZBreakdown).toEqual([]);
    expect(unknownPlayer.statlyZMissingCategories).toEqual([...REAL_DATA_NINE_CATEGORY_PRESET]);
    expect(unknownPlayer.avgPoints).toBeUndefined();
  });

  it("returns the league's direction for each selected category", async () => {
    prismaMocks.draft.findUnique.mockResolvedValueOnce({
      id: 'cmq29ngg50004ux5s39ya2azu',
      createdAt: new Date('2026-06-06T10:00:00.000Z'),
      startedAt: null,
      completedAt: null,
      leagueId: 'league-1',
      league: {
        categoriesJson: ['goals', 'tackles'],
        settings: { categoryDirectionsJson: { tackles: 'LOW_WINS', inside50s: 'LOW_WINS' } },
      },
    });

    const response = await GET(request(), {
      params: Promise.resolve({ id: 'cmq29ngg50004ux5s39ya2azu' }),
    });
    const body = await response.json();

    expect(body.data.categoryDirections).toEqual({ goals: 'HIGH_WINS', tackles: 'LOW_WINS' });
  });

  it("scores Statly Z with the league's direction, so more goals lowers Z in a LOW_WINS goals league", async () => {
    const statsPlayer = (id: string, name: string, team: string, goals: number) => ({
      id,
      name,
      team,
      position: 'FWD',
      games: 2,
      statsSeason: 2026,
      availableStatSeasons: [2026],
      statsBySeason: {
        '2026': {
          games: 2,
          dataThrough: '2026-03-15',
          stats: { goals },
          basisByStat: { goals: 'TOTAL' },
        },
      },
      stats: {},
    });
    prismaMocks.draft.findUnique.mockResolvedValueOnce({
      id: 'cmq29ngg50004ux5s39ya2azu',
      createdAt: new Date('2026-06-06T10:00:00.000Z'),
      startedAt: null,
      completedAt: null,
      leagueId: 'league-1',
      league: {
        categoriesJson: ['goals'],
        settings: { categoryDirectionsJson: { goals: 'LOW_WINS' } },
      },
    });
    prismaMocks.player.findMany.mockResolvedValue([
      { id: 'ace_player', name: 'Ace Player', position: 'FWD', club: 'Adelaide', active: true },
      { id: 'quiet_player', name: 'Quiet Player', position: 'FWD', club: 'Brisbane', active: true },
    ]);
    dataMocks.getPlayers.mockResolvedValue([
      statsPlayer('ace_player', 'Ace Player', 'Adelaide', 10),
      statsPlayer('quiet_player', 'Quiet Player', 'Brisbane', 2),
    ]);

    const response = await GET(request(), {
      params: Promise.resolve({ id: 'cmq29ngg50004ux5s39ya2azu' }),
    });
    const body = await response.json();
    const byId = Object.fromEntries(
      body.data.players.map((player: { id: string }) => [player.id, player])
    );

    expect(byId.ace_player).toMatchObject({
      statlyZScore: -1,
      statlyZBreakdown: [{ category: 'goals', value: 5, zScore: -1 }],
    });
    expect(byId.quiet_player).toMatchObject({
      statlyZScore: 1,
      statlyZBreakdown: [{ category: 'goals', value: 1, zScore: 1 }],
    });
  });

  it('takes an unfiltered page from the full pool instead of querying it again', async () => {
    const pool = ['one', 'two', 'three', 'four', 'five'].map((id) => ({
      id,
      name: id,
      position: 'MID',
      club: 'Adelaide',
      active: true,
    }));
    prismaMocks.player.findMany.mockImplementation(async (args) =>
      args?.take === undefined ? pool : pool.slice(args.skip, args.skip + args.take)
    );
    const read = async (page: number) => {
      const response = await GET(
        request(`/api/drafts/cmq29ngg50004ux5s39ya2azu/players?page=${page}&pageSize=2`),
        { params: Promise.resolve({ id: 'cmq29ngg50004ux5s39ya2azu' }) }
      );
      const { data } = await response.json();
      return {
        ids: data.players.map((player: { id: string }) => player.id),
        hasMore: data.pagination.hasMore,
      };
    };

    expect(await read(1)).toEqual({ ids: ['one', 'two'], hasMore: true });
    expect(prismaMocks.player.findMany).toHaveBeenCalledTimes(1);
    expect(await read(2)).toEqual({ ids: ['three', 'four'], hasMore: true });
    expect(await read(3)).toEqual({ ids: ['five'], hasMore: false });
  });

  it('accepts a page large enough for the whole pool and rejects a larger one', async () => {
    const read = (pageSize: number) =>
      GET(request(`/api/drafts/cmq29ngg50004ux5s39ya2azu/players?page=1&pageSize=${pageSize}`), {
        params: Promise.resolve({ id: 'cmq29ngg50004ux5s39ya2azu' }),
      });

    expect((await read(1000)).status).toBe(200);
    expect((await read(1001)).status).toBe(400);
  });

  it('calculates Statly Z from the full available cohort before pagination and filters', async () => {
    const draftId = 'cmq29ngg50004ux5s39ya2azu';
    const pagePlayer = {
      id: 'ace_player',
      name: 'Ace Player',
      position: 'DEF',
      club: 'Adelaide',
      active: true,
    };
    const cohortOnlyPlayer = {
      id: 'baseline_player',
      name: 'Baseline Player',
      position: 'MID',
      club: 'Brisbane',
      active: true,
    };

    prismaMocks.draft.findUnique.mockResolvedValueOnce({
      id: draftId,
      createdAt: new Date('2026-06-06T10:00:00.000Z'),
      startedAt: null,
      completedAt: null,
      leagueId: 'league-1',
      league: {
        categoriesJson: ['goals'],
      },
    });
    prismaMocks.player.findMany.mockImplementation(async (args) => {
      if (args?.take === 3 && args?.skip === 0) {
        return [pagePlayer];
      }

      return [pagePlayer, cohortOnlyPlayer];
    });
    const cohortStatsPlayers = [
      {
        id: 'ace_player',
        name: 'Ace Player',
        team: 'Adelaide',
        position: 'DEF',
        games: 2,
        statsSeason: 2026,
        availableStatSeasons: [2026],
        statsBySeason: {
          '2026': {
            games: 2,
            dataThrough: '2026-03-15',
            stats: {
              goals: 10,
              aflFantasy: 200,
            },
            basisByStat: { goals: 'TOTAL', aflFantasy: 'TOTAL' },
          },
        },
        stats: {},
      },
      {
        id: 'baseline_player',
        name: 'Baseline Player',
        team: 'Brisbane',
        position: 'MID',
        games: 2,
        statsSeason: 2026,
        availableStatSeasons: [2026],
        statsBySeason: {
          '2026': {
            games: 2,
            dataThrough: '2026-03-15',
            stats: {
              goals: 2,
              aflFantasy: 100,
            },
            basisByStat: { goals: 'TOTAL', aflFantasy: 'TOTAL' },
          },
        },
        stats: {},
      },
    ];
    dataMocks.getPlayers
      .mockResolvedValueOnce(cohortStatsPlayers)
      .mockResolvedValueOnce(cohortStatsPlayers);

    const response = await GET(
      request(`/api/drafts/${draftId}/players?q=Ace&position=DEF&page=1&pageSize=2`),
      {
        params: Promise.resolve({ id: draftId }),
      }
    );

    expect(response.status).toBe(200);
    const body = await response.json();

    expect(body.data.players).toHaveLength(1);
    expect(body.data.players[0]).toMatchObject({
      id: 'ace_player',
      statlyZScore: 1,
      statlyZBreakdown: [
        {
          category: 'goals',
          value: 5,
          zScore: 1,
        },
      ],
      statlyZMissingCategories: [],
    });
    expect(body.data.players[0]).not.toHaveProperty('statsTotal');

    const pageCall = prismaMocks.player.findMany.mock.calls.find(
      ([args]) => args?.take === 3 && args?.skip === 0
    );
    const cohortCall = prismaMocks.player.findMany.mock.calls.find(
      ([args]) => args?.take === undefined
    );

    expect(pageCall?.[0]).toMatchObject({
      where: {
        active: true,
        position: 'DEF',
        name: { contains: 'Ace' },
        picks: { none: { draftId } },
      },
      skip: 0,
      take: 3,
    });
    expect(pageCall?.[0].where.name).toEqual({ contains: 'Ace' });
    expect(cohortCall?.[0]).toMatchObject({
      where: {
        active: true,
        picks: { none: { draftId } },
      },
    });
    expect(cohortCall?.[0].where).not.toHaveProperty('name');
    expect(cohortCall?.[0].where).not.toHaveProperty('position');
  });

  it('enriches draft pool rows with consensus ADP, rostered share, club bye rounds, and Footywire injury diagnosis/ETA', async () => {
    prismaMocks.pick.groupBy.mockResolvedValueOnce([
      { playerId: 'caleb_daniel', _avg: { overall: 14.44 }, _count: { _all: 5 } },
    ]);
    prismaMocks.draft.findMany.mockResolvedValueOnce([
      { leagueId: 'league-1' },
      { leagueId: 'league-2' },
    ]);
    prismaMocks.leagueRosterPlayer.groupBy.mockResolvedValueOnce([
      { playerId: 'caleb_daniel', _count: { _all: 2 } },
    ]);
    prismaMocks.aflMatch.findMany.mockImplementation(
      async ({ where }: { where: { season: number } }) =>
        where.season === 2027
          ? [
              { roundNumber: 12, homeTeam: 'North Melbourne', awayTeam: 'Adelaide' },
              { roundNumber: 13, homeTeam: 'Adelaide', awayTeam: 'Carlton' },
            ]
          : []
    );
    prismaMocks.injuryListSnapshot.findFirst.mockResolvedValueOnce({
      confirmedAt: new Date('2026-06-07T01:00:00.000Z'),
      entries: [
        {
          playerId: 'caleb_daniel',
          status: 'WEEKS',
          injuryRaw: 'Hamstring',
          returnRaw: '2-3 weeks',
        },
      ],
    });

    const response = await GET(request(), {
      params: Promise.resolve({ id: 'cmq29ngg50004ux5s39ya2azu' }),
    });

    expect(response.status).toBe(200);
    const body = await response.json();
    const caleb = body.data.players.find((p: { id: string }) => p.id === 'caleb_daniel');
    expect(body.data.positionLimits).toEqual({ DEF: 5, MID: 7, RUC: 2, FWD: 4, BENCH: 4 });
    expect(caleb).toMatchObject({
      id: 'caleb_daniel',
      adp: 14.4,
      adpDraftCount: 5,
      rosteredPct: 100,
      byeRounds: [13],
      injuryStatus: 'injured',
      injuryDetail: 'Hamstring',
      injuryReturn: '2-3 weeks',
    });
  });

  it('includes already-drafted players with statlyZBreakdown and byeRounds on page 1 when picks exist', async () => {
    prismaMocks.pick.findFirst.mockResolvedValueOnce({
      madeAt: new Date('2026-06-07T02:00:00.000Z'),
    });
    prismaMocks.player.findMany.mockImplementation(
      async ({ where }: { where?: { picks?: { some?: unknown } } }) => {
        if (where?.picks?.some) {
          return [
            {
              id: 'caleb_daniel',
              name: 'Caleb Daniel',
              position: 'DEF',
              club: 'North Melbourne',
              active: true,
            },
          ];
        }
        return [
          {
            id: 'unknown_player',
            name: 'Unknown Player',
            position: 'MID',
            club: 'Adelaide',
            active: true,
          },
        ];
      }
    );
    prismaMocks.aflMatch.findMany.mockResolvedValueOnce([
      { roundNumber: 12, homeTeam: 'North Melbourne', awayTeam: 'Adelaide' },
      { roundNumber: 13, homeTeam: 'Adelaide', awayTeam: 'Carlton' },
    ]);

    const response = await GET(request(), {
      params: Promise.resolve({ id: 'cmq29ngg50004ux5s39ya2azu' }),
    });
    expect(response.status).toBe(200);
    const body = await response.json();

    expect(body.data.draftedPlayers).toHaveLength(1);
    expect(body.data.draftedPlayers[0]).toMatchObject({
      id: 'caleb_daniel',
      isAvailable: false,
      byeRounds: [13],
    });
    expect(body.data.draftedPlayers[0].statlyZBreakdown.length).toBeGreaterThan(0);
  });
});
