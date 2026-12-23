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
    loadMemberClaims = vi.fn(async () => []);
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

import { GET } from './route';

const HOLD_ENDS = new Date(Date.now() + 12 * 60 * 60 * 1000);

describe('GET /api/leagues/[id]/waivers available players', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getAuthenticatedUserId.mockResolvedValue('user-1');
    mocks.getLeagueMembershipAccess.mockResolvedValue({ isMember: true });
    mocks.getTransactionWindow.mockResolvedValue({ open: true });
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
