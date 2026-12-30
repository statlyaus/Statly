// cspell:words Bazza Bontempelli Daicos
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const mockGetAuthenticatedUserId = vi.fn();
const mockPrisma = vi.hoisted(() => ({
  leagueMember: { findMany: vi.fn() },
  leagueKeeper: { findMany: vi.fn() },
  draft: { findFirst: vi.fn() },
  leagueRosterPlayer: { findMany: vi.fn() },
  player: { findMany: vi.fn() },
}));
const mockGetCategoryRankings = vi.hoisted(() => vi.fn());
const mockLoadLeagueMatchupReadModel = vi.hoisted(() => vi.fn());

vi.mock('@/lib/serverAuth', () => ({
  getAuthenticatedUserId: (...args: unknown[]) => mockGetAuthenticatedUserId(...args),
}));
vi.mock('@/lib/prisma', () => ({ prisma: mockPrisma }));
const mockHolds = vi.hoisted(() => vi.fn());
vi.mock('@/server/waivers/waiverOnlyPlayers', () => ({ loadWaiverOnlyHolds: mockHolds }));
vi.mock('@/server/leagues/transactionWindow', () => ({
  getTransactionWindow: vi.fn().mockResolvedValue({ open: true }),
}));
vi.mock('@/server/players/currentStatsSeason', () => ({
  resolveCurrentStatsSeason: vi.fn().mockResolvedValue(2026),
}));
vi.mock('@/server/rankings/getCategoryRankings', () => ({
  getCategoryRankings: (...args: unknown[]) => mockGetCategoryRankings(...args),
}));
vi.mock('@/server/leagues/matchupReadModel', () => ({
  loadLeagueMatchupReadModel: (...args: unknown[]) => mockLoadLeagueMatchupReadModel(...args),
}));

import { GET } from '@/app/api/companion/context/route';
import { REAL_DATA_NINE_CATEGORY_PRESET } from '@/types/fantasyCategories';

describe('GET /api/companion/context', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.leagueKeeper.findMany.mockResolvedValue([]);
    mockPrisma.leagueRosterPlayer.findMany.mockResolvedValue([]);
    mockPrisma.draft.findFirst.mockResolvedValue(null);
    mockHolds.mockResolvedValue([]);
  });

  it('returns 401 when unauthenticated and 403 when requesting a league the user is not in', async () => {
    mockGetAuthenticatedUserId.mockResolvedValueOnce(null);
    const unauthRes = await GET(new NextRequest('http://localhost/api/companion/context'));
    expect(unauthRes.status).toBe(401);

    mockGetAuthenticatedUserId.mockResolvedValueOnce('user-1');
    mockPrisma.leagueMember.findMany.mockResolvedValueOnce([
      {
        id: 'm1',
        teamName: 'Daicos & Chill',
        league: {
          id: 'league-1',
          name: 'Bayside 9-Cat',
          categoriesJson: [...REAL_DATA_NINE_CATEGORY_PRESET],
          settings: { categoryDirectionsJson: null },
        },
      },
    ]);

    const forbiddenRes = await GET(
      new NextRequest('http://localhost/api/companion/context?leagueId=other-league')
    );
    expect(forbiddenRes.status).toBe(403);
  });

  it('fails closed with 500 when live matchup or rankings reads fail instead of returning degraded 200 state', async () => {
    mockGetAuthenticatedUserId.mockResolvedValueOnce('user-1');
    mockPrisma.leagueMember.findMany.mockResolvedValueOnce([
      {
        id: 'm1',
        teamName: 'Daicos & Chill',
        league: {
          id: 'league-1',
          name: 'Bayside 9-Cat',
          categoriesJson: [...REAL_DATA_NINE_CATEGORY_PRESET],
          settings: { categoryDirectionsJson: null },
        },
      },
    ]);
    mockGetCategoryRankings.mockResolvedValueOnce({ players: [] });
    mockPrisma.player.findMany.mockResolvedValueOnce([]);
    mockLoadLeagueMatchupReadModel.mockRejectedValueOnce(new Error('Live totals unavailable'));

    const res = await GET(new NextRequest('http://localhost/api/companion/context'));
    expect(res.status).toBe(500);
  });

  it('returns league-tailored 9-cat player badges, merges unranked active players, and rounds viewer-oriented H2H swing categories', async () => {
    mockGetAuthenticatedUserId.mockResolvedValueOnce('user-1');
    mockPrisma.leagueMember.findMany.mockResolvedValueOnce([
      {
        id: 'm-away',
        teamName: 'Daicos & Chill',
        league: {
          id: 'league-1',
          name: 'Bayside 9-Cat',
          categoriesJson: [...REAL_DATA_NINE_CATEGORY_PRESET],
          settings: { categoryDirectionsJson: null },
        },
      },
    ]);
    mockPrisma.leagueRosterPlayer.findMany.mockResolvedValueOnce([
      {
        playerId: 'p-daicos',
        memberId: 'm-away',
        member: { teamName: 'Daicos & Chill', isActive: true },
      },
      {
        playerId: 'p-bont',
        memberId: 'm-home',
        member: { teamName: 'Bontempelli FC', isActive: true },
      },
      {
        playerId: 'p-green',
        memberId: 'm-away',
        member: { teamName: 'Daicos & Chill', isActive: true },
      },
    ]);
    mockHolds.mockResolvedValueOnce([
      { playerId: 'p-xerri', processingAt: new Date('2026-06-01T00:00:00.000Z') },
    ]);
    mockPrisma.player.findMany.mockResolvedValueOnce([
      { id: 'p-daicos', name: 'Nick Daicos', club: 'Collingwood', position: 'DEF/MID' },
      { id: 'p-green', name: 'Tom Green', club: 'GWS', position: 'MID' },
      { id: 'p-xerri', name: 'Tristan Xerri', club: 'North Melbourne', position: 'RUC' },
    ]);
    mockGetCategoryRankings.mockResolvedValueOnce({
      players: [
        {
          playerId: 'p-daicos',
          playerName: 'Nick Daicos',
          team: 'Collingwood',
          position: 'DEF/MID',
          games: 18,
          rank: 1,
          overall: 11.42,
          categories: {
            metresGained: { perGame: 560, zScore: 2.1 },
            disposalEffPct: { perGame: 81.4, zScore: 1.5 },
            goals: { perGame: 0.8, zScore: 0.1 },
          },
        },
        {
          playerId: 'p-bont',
          playerName: 'Marcus Bontempelli',
          team: 'Western Bulldogs',
          position: 'MID',
          games: 17,
          rank: 2,
          overall: 10.88,
          categories: {
            clearances: { perGame: 7.4, zScore: 1.9 },
            tackles: { perGame: 6.8, zScore: 1.6 },
          },
        },
        {
          playerId: 'p-taylor',
          playerName: 'Sam Taylor',
          team: 'GWS',
          position: 'DEF',
          games: 15,
          rank: 14,
          overall: 6.25,
          categories: {
            intercepts: { perGame: 9.2, zScore: 2.4 },
            contestedMarks: { perGame: 2.7, zScore: 1.8 },
          },
        },
      ],
    });

    // Viewer is AWAY ("m-away") against HOME ("m-home") to prove perspective flipping!
    mockLoadLeagueMatchupReadModel.mockResolvedValueOnce({
      round: 5,
      competitionStatus: 'ACTIVE',
      matchups: [
        {
          id: 'match-1',
          round: 5,
          status: 'LIVE',
          provisional: true,
          homeMember: { id: 'm-home', teamName: 'Bontempelli FC' },
          awayMember: { id: 'm-away', teamName: 'Daicos & Chill' },
          homeCategoryWins: 3,
          awayCategoryWins: 5,
          drawnCategories: 1,
          categoryRows: [
            {
              category: 'clearances',
              label: 'Clearances',
              shortLabel: 'CL',
              homeValue: 42,
              awayValue: 40,
              direction: 'HIGH_WINS',
              winner: 'home',
            },
            {
              category: 'contestedMarks',
              label: 'Contested Marks',
              shortLabel: 'CM',
              homeValue: 11,
              awayValue: 11,
              direction: 'HIGH_WINS',
              winner: 'draw',
            },
            {
              category: 'disposalEffPct',
              label: 'Disposal Efficiency %',
              shortLabel: 'DE%',
              homeValue: 76.47058823529412,
              awayValue: 78.126,
              direction: 'HIGH_WINS',
              winner: 'away',
            },
            {
              category: 'metresGained',
              label: 'Metres Gained',
              shortLabel: 'MG',
              homeValue: 3200,
              awayValue: 4100,
              direction: 'HIGH_WINS',
              winner: 'away',
            },
          ],
        },
      ],
    });

    const res = await GET(new NextRequest('http://localhost/api/companion/context'));
    expect(res.status).toBe(200);
    const json = await res.json();

    expect(json.success).toBe(true);
    expect(json.data.activeLeagueId).toBe('league-1');
    expect(json.data.players).toEqual([
      {
        id: 'p-daicos',
        name: 'Nick Daicos',
        club: 'Collingwood',
        position: 'DEF/MID',
        games: 18,
        rank: 1,
        overallZ: 11.42,
        topCategories: ['MG', 'DE%'],
        categoryStats: [
          { key: 'goals', shortLabel: 'G', perGame: 0.8, zScore: 0.1 },
          { key: 'metresGained', shortLabel: 'MG', perGame: 560, zScore: 2.1 },
          { key: 'disposalEffPct', shortLabel: 'DE%', perGame: 81.4, zScore: 1.5 },
        ],
        availability: 'your-team',
        ownerTeamName: 'Daicos & Chill',
      },
      {
        id: 'p-bont',
        name: 'Marcus Bontempelli',
        club: 'Western Bulldogs',
        position: 'MID',
        games: 17,
        rank: 2,
        overallZ: 10.88,
        topCategories: ['CL', 'T'],
        categoryStats: [
          { key: 'clearances', shortLabel: 'CL', perGame: 7.4, zScore: 1.9 },
          { key: 'tackles', shortLabel: 'T', perGame: 6.8, zScore: 1.6 },
        ],
        availability: 'owned',
        ownerTeamName: 'Bontempelli FC',
      },
      {
        id: 'p-taylor',
        name: 'Sam Taylor',
        club: 'GWS',
        position: 'DEF',
        games: 15,
        rank: 14,
        overallZ: 6.25,
        topCategories: ['ITC', 'CM'],
        categoryStats: [
          { key: 'intercepts', shortLabel: 'ITC', perGame: 9.2, zScore: 2.4 },
          { key: 'contestedMarks', shortLabel: 'CM', perGame: 2.7, zScore: 1.8 },
        ],
        availability: 'free-agent',
        ownerTeamName: null,
      },
      {
        id: 'p-green',
        name: 'Tom Green',
        club: 'GWS',
        position: 'MID',
        games: 0,
        rank: null,
        overallZ: null,
        topCategories: [],
        categoryStats: [],
        availability: 'your-team',
        ownerTeamName: 'Daicos & Chill',
      },
      {
        id: 'p-xerri',
        name: 'Tristan Xerri',
        club: 'North Melbourne',
        position: 'RUC',
        games: 0,
        rank: null,
        overallZ: null,
        topCategories: [],
        categoryStats: [],
        availability: 'waivers',
        ownerTeamName: null,
      },
    ]);

    expect(json.data.matchup).toMatchObject({
      round: 5,
      status: 'LIVE',
      provisional: true,
      myTeamName: 'Daicos & Chill',
      opponentTeamName: 'Bontempelli FC',
      wins: 5,
      losses: 3,
      draws: 1,
    });
    const deRow = json.data.matchup.categories.find(
      (cat: { shortLabel: string }) => cat.shortLabel === 'DE%'
    );
    expect(deRow).toMatchObject({
      myValue: 78.13,
      opponentValue: 76.47,
      margin: 1.66,
      state: 'winning',
    });
    expect(json.data.matchup.swingCategories[0]).toMatchObject({
      shortLabel: 'CM',
      state: 'tied',
    });
    expect(json.data.matchup.swingCategories[1]).toMatchObject({
      shortLabel: 'DE%',
      myValue: 78.13,
      opponentValue: 76.47,
      state: 'winning',
    });
  });

  it('omits noisy 0 vs 0 swing categories while a round is still SCHEDULED', async () => {
    mockGetAuthenticatedUserId.mockResolvedValueOnce('user-1');
    mockPrisma.leagueMember.findMany.mockResolvedValueOnce([
      {
        id: 'm-home',
        teamName: 'Bontempelli FC',
        league: {
          id: 'league-1',
          name: 'Bayside 9-Cat',
          categoriesJson: [...REAL_DATA_NINE_CATEGORY_PRESET],
          settings: { categoryDirectionsJson: null },
        },
      },
    ]);
    mockPrisma.leagueRosterPlayer.findMany.mockResolvedValueOnce([]);
    mockGetCategoryRankings.mockResolvedValueOnce({ players: [] });
    mockPrisma.player.findMany.mockResolvedValueOnce([]);
    mockLoadLeagueMatchupReadModel.mockResolvedValueOnce({
      round: 1,
      competitionStatus: 'ACTIVE',
      matchups: [
        {
          id: 'match-1',
          round: 1,
          status: 'SCHEDULED',
          provisional: false,
          homeMember: { id: 'm-home', teamName: 'Bontempelli FC' },
          awayMember: { id: 'm-away', teamName: 'Daicos & Chill' },
          homeCategoryWins: 0,
          awayCategoryWins: 0,
          drawnCategories: 9,
          categoryRows: [
            {
              category: 'goals',
              label: 'Goals',
              shortLabel: 'G',
              homeValue: 0,
              awayValue: 0,
              direction: 'HIGH_WINS',
              winner: 'draw',
            },
          ],
        },
      ],
    });

    const res = await GET(new NextRequest('http://localhost/api/companion/context'));
    const json = await res.json();
    expect(json.data.matchup.status).toBe('SCHEDULED');
    expect(json.data.matchup.swingCategories).toEqual([]);
  });

  it.each([
    ['a bye', { viewerBye: { id: 'bye-1' } }, 'bye', 7],
    ['a round without them', {}, 'not-playing', 7],
    ['a finished season', { competitionStatus: 'COMPLETE' }, 'not-playing', 7],
    ['a published season', { competitionStatus: 'PUBLISHED' }, 'pre-season', null],
    ['no fixture', { competitionStatus: 'SETUP', roundContext: null }, 'pre-season', null],
  ])('says why there is no matchup: %s', async (_name, model, matchupState, matchupRound) => {
    mockGetAuthenticatedUserId.mockResolvedValueOnce('user-1');
    mockPrisma.leagueMember.findMany.mockResolvedValueOnce([
      {
        id: 'm1',
        teamName: 'Daicos & Chill',
        league: {
          id: 'league-1',
          name: 'Bayside 9-Cat',
          categoriesJson: [...REAL_DATA_NINE_CATEGORY_PRESET],
          settings: { categoryDirectionsJson: null },
        },
      },
    ]);
    mockGetCategoryRankings.mockResolvedValueOnce({ players: [] });
    mockPrisma.player.findMany.mockResolvedValueOnce([]);
    mockLoadLeagueMatchupReadModel.mockResolvedValueOnce({
      round: 7,
      competitionStatus: 'ACTIVE',
      roundContext: { round: 7 },
      // A bye card has no home or away side.
      matchups: 'viewerBye' in model ? [{ id: 'bye-1', homeMember: null, awayMember: null }] : [],
      ...model,
    });

    const res = await GET(new NextRequest('http://localhost/api/companion/context'));
    const json = await res.json();
    expect(json.data).toMatchObject({ matchup: null, matchupState, matchupRound });
  });
});
