import type { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const authMocks = vi.hoisted(() => ({
  getAuthenticatedUserId: vi.fn(),
}));

const membershipMocks = vi.hoisted(() => ({
  getLeagueMembershipAccess: vi.fn(),
}));

const poolMocks = vi.hoisted(() => ({
  listStatSeasons: vi.fn(),
  listSeasonStatPlayers: vi.fn(),
}));

const prismaMocks = vi.hoisted(() => ({
  league: {
    findUnique: vi.fn(),
  },
  leagueMember: {
    findFirst: vi.fn(),
  },
  player: {
    findMany: vi.fn(),
  },
  pick: {
    groupBy: vi.fn(),
  },
  draft: {
    findMany: vi.fn(),
  },
  leagueRosterPlayer: {
    groupBy: vi.fn(),
  },
  aflMatch: {
    findMany: vi.fn(),
  },
  leagueKeeper: {
    findMany: vi.fn(),
  },
  preDraftQueue: {
    findMany: vi.fn(),
  },
  draftWatchlist: {
    findMany: vi.fn(),
  },
  injuryListSnapshot: {
    findFirst: vi.fn(),
  },
}));

const ownershipMocks = vi.hoisted(() => ({
  getTransactionWindow: vi.fn(),
  loadLeaguePlayerStatuses: vi.fn(),
}));

vi.mock('@/lib/serverAuth', () => authMocks);
vi.mock('@/server/leagues/transactionWindow', () => ({
  getTransactionWindow: ownershipMocks.getTransactionWindow,
}));
vi.mock('@/server/players/leaguePlayers', () => ({
  loadLeaguePlayerStatuses: ownershipMocks.loadLeaguePlayerStatuses,
}));
vi.mock('@/server/leagues/membership', () => membershipMocks);
vi.mock('@/server/players/playerPoolReadModel', () => poolMocks);
vi.mock('@/lib/prisma', () => ({ prisma: prismaMocks }));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { GET } from '@/app/api/leagues/[id]/players/route';
import {
  LeaguePlayerResearchAccessError,
  loadLeaguePlayerResearchSnapshot,
} from '@/server/leagues/leaguePlayerResearchReadModel';

function makeRequest(path = '/api/leagues/league-1/players') {
  return new Request(`https://statly.test${path}`) as NextRequest;
}

function seasonStatPlayer({
  id,
  name,
  team,
  position,
  season,
  games,
  goals,
  tackles,
  disposalEffPct,
}: {
  id: string;
  name: string;
  team: string;
  position: string;
  season: number;
  games: number;
  goals: number;
  tackles: number;
  disposalEffPct: number;
}) {
  return {
    id,
    name,
    team,
    position,
    games,
    statsSeason: season,
    availableStatSeasons: [2026, 2025, 2024],
    statsBySeason: {
      [String(season)]: {
        club: team,
        games,
        dataThrough: `${season}-09-01`,
        stats: {
          goals,
          tackles,
          disposalEffPct,
        },
        basisByStat: {
          goals: 'TOTAL' as const,
          tackles: 'TOTAL' as const,
          disposalEffPct: 'PER_GAME' as const,
        },
      },
    },
    stats: {},
  };
}

describe('GET /api/leagues/[id]/players', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    authMocks.getAuthenticatedUserId.mockResolvedValue('user-1');
    membershipMocks.getLeagueMembershipAccess.mockResolvedValue({
      leagueId: 'league-1',
      userId: 'user-1',
      isMember: true,
      canManage: false,
    });

    prismaMocks.league.findUnique.mockResolvedValue({
      id: 'league-1',
      categoriesJson: ['goals', 'tackles', 'disposalEffPct'],
      activeSeason: { id: 'season-2026', year: 2026, label: '2026' },
      settings: {
        categoryDirectionsJson: { goals: 'HIGH_WINS', tackles: 'HIGH_WINS' },
      },
      drafts: [{ id: 'draft-2026', status: 'SCHEDULED' }],
      rosterPlayers: [],
    });
    prismaMocks.leagueMember.findFirst.mockResolvedValue({ id: 'member-1' });
    prismaMocks.preDraftQueue.findMany.mockResolvedValue([{ playerId: 'p-daicos', rank: 1 }]);
    prismaMocks.draftWatchlist.findMany.mockResolvedValue([{ playerId: 'p-houston', priority: 1 }]);
    prismaMocks.leagueKeeper.findMany.mockResolvedValue([]);
    prismaMocks.injuryListSnapshot.findFirst.mockResolvedValue(null);
    prismaMocks.pick.groupBy.mockResolvedValue([]);
    prismaMocks.draft.findMany.mockResolvedValue([]);
    prismaMocks.leagueRosterPlayer.groupBy.mockResolvedValue([]);
    prismaMocks.aflMatch.findMany.mockResolvedValue([]);

    prismaMocks.player.findMany.mockResolvedValue([
      {
        id: 'p-daicos',
        name: 'Nick Daicos',
        club: 'Collingwood',
        position: 'DEF/MID',
        previousPosition: 'MID',
        active: true,
      },
      {
        id: 'p-houston',
        name: 'Dan Houston',
        club: 'Collingwood',
        position: 'DEF',
        previousPosition: null,
        active: true,
      },
    ]);

    poolMocks.listStatSeasons.mockResolvedValue([2026, 2025, 2024]);
    poolMocks.listSeasonStatPlayers.mockImplementation(async ({ season }: { season: number }) => {
      if (season === 2026) {
        return [
          seasonStatPlayer({
            id: 'p-daicos',
            name: 'Nick Daicos',
            team: 'Collingwood',
            position: 'DEF/MID',
            season: 2026,
            games: 20,
            goals: 20,
            tackles: 100,
            disposalEffPct: 76.4,
          }),
          seasonStatPlayer({
            id: 'p-houston',
            name: 'Dan Houston',
            team: 'Collingwood',
            position: 'DEF',
            season: 2026,
            games: 18,
            goals: 9,
            tackles: 54,
            disposalEffPct: 81.2,
          }),
        ];
      }
      if (season === 2025) {
        return [
          seasonStatPlayer({
            id: 'p-daicos',
            name: 'Nick Daicos',
            team: 'Collingwood',
            position: 'MID',
            season: 2025,
            games: 23,
            goals: 23,
            tackles: 92,
            disposalEffPct: 74.1,
          }),
          seasonStatPlayer({
            id: 'p-houston',
            name: 'Dan Houston',
            team: 'Port Adelaide',
            position: 'DEF',
            season: 2025,
            games: 22,
            goals: 11,
            tackles: 66,
            disposalEffPct: 79.5,
          }),
        ];
      }
      return [
        seasonStatPlayer({
          id: 'p-daicos',
          name: 'Nick Daicos',
          team: 'Collingwood',
          position: 'DEF',
          season: 2024,
          games: 22,
          goals: 18,
          tackles: 88,
          disposalEffPct: 75.0,
        }),
      ];
    });
  });

  it('refuses unauthenticated and non-member requests at the server boundary', async () => {
    authMocks.getAuthenticatedUserId.mockResolvedValueOnce(null);
    const unauth = await GET(makeRequest(), { params: Promise.resolve({ id: 'league-1' }) });
    expect(unauth.status).toBe(401);

    membershipMocks.getLeagueMembershipAccess.mockResolvedValueOnce({
      leagueId: 'league-1',
      userId: 'outsider',
      isMember: false,
      canManage: false,
    });
    await expect(
      loadLeaguePlayerResearchSnapshot({ leagueId: 'league-1', userId: 'outsider' })
    ).rejects.toBeInstanceOf(LeaguePlayerResearchAccessError);

    membershipMocks.getLeagueMembershipAccess.mockResolvedValueOnce({
      leagueId: 'league-1',
      userId: 'outsider',
      isMember: false,
      canManage: false,
    });
    const forbidden = await GET(makeRequest(), { params: Promise.resolve({ id: 'league-1' }) });
    expect(forbidden.status).toBe(403);
  });

  it('returns multi-year stats (this year, last year, 2 years ago), season totals, position changes, and pre-draft shortlist state', async () => {
    const response = await GET(makeRequest('/api/leagues/league-1/players?statSeason=2025'), {
      params: Promise.resolve({ id: 'league-1' }),
    });

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    const body = await response.json();

    expect(body.data.statSeason).toBe(2025);
    expect(body.data.statSeasons).toEqual([2026, 2025, 2024]);
    expect(body.data.selectedCategories).toEqual(['goals', 'tackles', 'disposalEffPct']);
    expect(body.data.draft).toEqual({
      id: 'draft-2026',
      status: 'SCHEDULED',
      canWatchlist: true,
      canQueue: true,
    });
    expect(body.data.queuePlayerIds).toEqual(['p-daicos']);
    expect(body.data.watchedPlayerIds).toEqual(['p-houston']);

    const daicos = body.data.players.find((p: { id: string }) => p.id === 'p-daicos');
    const houston = body.data.players.find((p: { id: string }) => p.id === 'p-houston');

    expect(daicos).toMatchObject({
      id: 'p-daicos',
      position: 'DEF/MID',
      previousPosition: 'MID',
      gamesPlayed: 23,
      statsSeason: 2025,
      stats: {
        goals: 1,
        tackles: 4,
        disposalEffPct: 74.1,
      },
      seasonTotals: {
        goals: 23,
        tackles: 92,
        disposalEffPct: 74.1,
      },
    });
    expect(daicos.recentSeasons.map((s: { season: number }) => s.season)).toEqual([
      2026, 2025, 2024,
    ]);
    expect(houston.seasonClub).toBe('Port Adelaide');
    expect(houston.club).toBe('Collingwood');
  });

  it('still serves league-scored player research before the commissioner schedules a draft', async () => {
    prismaMocks.league.findUnique.mockResolvedValueOnce({
      id: 'league-1',
      categoriesJson: ['goals', 'tackles'],
      activeSeason: { id: 'season-2026', year: 2026, label: '2026' },
      settings: { categoryDirectionsJson: null },
      drafts: [],
      rosterPlayers: [],
    });

    const response = await GET(makeRequest(), { params: Promise.resolve({ id: 'league-1' }) });
    expect(response.status).toBe(200);
    const body = await response.json();

    expect(body.data.draft).toBeNull();
    expect(body.data.queuePlayerIds).toEqual([]);
    expect(body.data.watchedPlayerIds).toEqual([]);
    expect(body.data.players).toHaveLength(2);
  });

  it('disables pre-draft queue permission for a non-drafting Bloodsucker member excluded from DraftOrder', async () => {
    prismaMocks.league.findUnique.mockResolvedValueOnce({
      id: 'league-1',
      categoriesJson: ['goals', 'tackles'],
      activeSeason: { id: 'season-2026', year: 2026, label: '2026' },
      settings: { maxTeams: 10, categoryDirectionsJson: null },
      drafts: [
        {
          id: 'draft-2026',
          status: 'SCHEDULED',
          orders: [{ memberId: 'member-2' }, { memberId: 'member-3' }],
        },
      ],
      rosterPlayers: [],
    });

    const response = await GET(makeRequest(), { params: Promise.resolve({ id: 'league-1' }) });
    expect(response.status).toBe(200);
    const body = await response.json();

    expect(body.data.draft).toEqual({
      id: 'draft-2026',
      status: 'SCHEDULED',
      canWatchlist: true,
      canQueue: false,
    });
    // The two teams that draft, not the ten the league can hold: the draft room counts the same.
    expect(body.data.teamCount).toBe(2);
    expect(body.data.queuePlayerIds).toEqual([]);
    expect(prismaMocks.preDraftQueue.findMany).not.toHaveBeenCalled();
  });

  it('includes league roster shape, ADP, rostered share, bye rounds, and detailed Footywire injury diagnosis/ETA', async () => {
    prismaMocks.league.findUnique.mockResolvedValueOnce({
      id: 'league-1',
      categoriesJson: ['goals', 'tackles', 'disposalEffPct'],
      activeSeason: { id: 'season-2026', year: 2026, label: '2026' },
      settings: {
        maxTeams: 10,
        positionLimitsJson: { DEF: 4, MID: 6, RUC: 1, FWD: 4, BENCH: 4 },
        categoryDirectionsJson: { goals: 'HIGH_WINS', tackles: 'HIGH_WINS' },
      },
      drafts: [{ id: 'draft-2026', status: 'SCHEDULED' }],
      rosterPlayers: [],
    });
    prismaMocks.pick.groupBy.mockResolvedValueOnce([
      { playerId: 'p-daicos', _avg: { overall: 1.5 }, _count: { _all: 8 } },
    ]);
    prismaMocks.draft.findMany.mockResolvedValueOnce([
      { leagueId: 'league-a' },
      { leagueId: 'league-b' },
      { leagueId: 'league-c' },
      { leagueId: 'league-d' },
    ]);
    prismaMocks.leagueRosterPlayer.groupBy.mockResolvedValueOnce([
      { playerId: 'p-daicos', _count: { _all: 3 } },
    ]);
    prismaMocks.aflMatch.findMany.mockImplementation(
      async ({ where }: { where: { season: number } }) =>
        where.season === 2026
          ? [
              { roundNumber: 13, homeTeam: 'Collingwood', awayTeam: 'Carlton' },
              { roundNumber: 14, homeTeam: 'Carlton', awayTeam: 'Sydney' },
            ]
          : []
    );
    prismaMocks.injuryListSnapshot.findFirst.mockResolvedValueOnce({
      confirmedAt: new Date('2026-06-01T00:00:00.000Z'),
      entries: [
        {
          playerId: 'p-houston',
          status: 'TEST',
          injuryRaw: 'Calf tightness',
          returnRaw: 'Test',
        },
      ],
    });

    const response = await GET(makeRequest(), { params: Promise.resolve({ id: 'league-1' }) });
    expect(response.status).toBe(200);
    const body = await response.json();

    expect(body.data.teamCount).toBe(10);
    expect(body.data.positionLimits).toEqual({ DEF: 4, MID: 6, RUC: 1, FWD: 4, BENCH: 4 });

    const daicos = body.data.players.find((p: { id: string }) => p.id === 'p-daicos');
    const houston = body.data.players.find((p: { id: string }) => p.id === 'p-houston');

    expect(daicos).toMatchObject({
      adp: 1.5,
      adpDraftCount: 8,
      rosteredPct: 75,
      byeRounds: [14],
    });
    expect(houston).toMatchObject({
      byeRounds: [14],
      injuryStatus: 'questionable',
      injuryDetail: 'Calf tightness',
      injuryReturn: 'Test',
    });
  });

  it('returns private watchlistItems including priority and scouting notes', async () => {
    prismaMocks.draftWatchlist.findMany.mockResolvedValueOnce([
      { playerId: 'p-houston', priority: 1, notes: '[Tier 1] Target at pick 20' },
      { playerId: 'p-daicos', priority: 2, notes: '[Avoid] Injury risk' },
    ]);

    const response = await GET(makeRequest(), { params: Promise.resolve({ id: 'league-1' }) });
    expect(response.status).toBe(200);
    const body = await response.json();

    expect(body.data.watchedPlayerIds).toEqual(['p-houston', 'p-daicos']);
    expect(body.data.watchlistItems).toEqual([
      { playerId: 'p-houston', priority: 1, notes: '[Tier 1] Target at pick 20' },
      { playerId: 'p-daicos', priority: 2, notes: '[Avoid] Injury risk' },
    ]);
  });

  describe('once the draft is over', () => {
    beforeEach(() => {
      prismaMocks.league.findUnique.mockResolvedValue({
        id: 'league-1',
        categoriesJson: ['goals', 'tackles'],
        activeSeason: { id: 'season-2026', year: 2026, label: '2026' },
        settings: { categoryDirectionsJson: null },
        drafts: [{ id: 'draft-2026', status: 'COMPLETED' }],
      });
      ownershipMocks.getTransactionWindow.mockResolvedValue({ open: true });
      ownershipMocks.loadLeaguePlayerStatuses.mockResolvedValue(new Map());
    });

    it('keeps owned players listed, with who has them and the move a coach can make', async () => {
      ownershipMocks.loadLeaguePlayerStatuses.mockResolvedValue(
        new Map([
          ['p-daicos', { kind: 'owned', memberId: 'member-2', teamName: 'Bay 13 Bruisers' }],
        ])
      );

      const snapshot = await loadLeaguePlayerResearchSnapshot({
        leagueId: 'league-1',
        userId: 'user-1',
      });

      expect(
        Object.fromEntries(snapshot!.players.map((player) => [player.id, player.leagueStatus]))
      ).toEqual({
        'p-daicos': {
          kind: 'owned',
          label: 'Owned by Bay 13 Bruisers',
          action: {
            label: 'Trade',
            href: '/leagues/league-1/trades?playerId=p-daicos&ownerMemberId=member-2',
          },
        },
        'p-houston': {
          kind: 'free_agent',
          label: 'Free agent',
          action: {
            label: 'Add',
            href: '/leagues/league-1?tab=waivers&playerId=p-houston&action=claim',
          },
        },
      });
      expect(snapshot!.closedReason).toBeUndefined();
    });

    it('offers a claim for a player on waivers and the roster for your own', async () => {
      ownershipMocks.loadLeaguePlayerStatuses.mockResolvedValue(
        new Map<string, object>([
          ['p-daicos', { kind: 'yours' }],
          ['p-houston', { kind: 'waivers', decidedAt: '2026-06-02T20:00:00.000Z' }],
        ])
      );

      const snapshot = await loadLeaguePlayerResearchSnapshot({
        leagueId: 'league-1',
        userId: 'user-1',
      });

      expect(snapshot!.players.map((player) => player.leagueStatus)).toEqual([
        {
          kind: 'yours',
          label: 'On your roster',
          action: { label: 'View roster', href: '/leagues/league-1?tab=roster&playerId=p-daicos' },
        },
        {
          kind: 'waivers',
          label: 'On waivers',
          action: {
            label: 'Claim',
            href: '/leagues/league-1?tab=waivers&playerId=p-houston&action=claim',
          },
        },
      ]);
    });

    it('offers no add, claim or trade while the league takes none, and says why', async () => {
      ownershipMocks.getTransactionWindow.mockResolvedValue({
        open: false,
        code: 'SEASON_COMPLETE',
        reason: 'The season is over.',
      });

      const snapshot = await loadLeaguePlayerResearchSnapshot({
        leagueId: 'league-1',
        userId: 'user-1',
      });

      expect(snapshot!.closedReason).toBe('The season is over.');
      expect(snapshot!.players.every((player) => player.leagueStatus?.action === null)).toBe(true);
    });
  });

  it('says nothing about ownership before the draft is over', async () => {
    const snapshot = await loadLeaguePlayerResearchSnapshot({
      leagueId: 'league-1',
      userId: 'user-1',
    });

    expect(snapshot!.players.every((player) => !('leagueStatus' in player))).toBe(true);
    expect(ownershipMocks.loadLeaguePlayerStatuses).not.toHaveBeenCalled();
  });
});
