import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getAuthenticatedUserId: vi.fn(),
  getLeagueMembershipAccess: vi.fn(),
  leagueFindUnique: vi.fn(),
  rosterFindMany: vi.fn(),
  lineupFindFirst: vi.fn(),
  lineupFindMany: vi.fn(),
  createSetupLineupRoundContext: vi.fn(),
  loadMemberLineup: vi.fn(),
  loadMemberLineupRoundContext: vi.fn(),
  loadRoundPlayerGameStarts: vi.fn(),
  loadRoundPlayerFixtures: vi.fn(),
  standingFindMany: vi.fn(),
  queryRaw: vi.fn(),
  findPlayersLockedForMove: vi.fn(),
  memberFindMany: vi.fn(),
  memberFindFirst: vi.fn(),
  matchupFindFirst: vi.fn(),
  normalizeLegacyBenchAssignments: vi.fn(),
  resolveCurrentCompetitionRoundNumber: vi.fn(),
  resolveRequestedLineupRound: vi.fn(),
  saveMemberLineup: vi.fn(),
  synchronizeLineupPlayerLocks: vi.fn(),
  loadLineupRoundSummaries: vi.fn(),
  resolveNextEditableRoundNumber: vi.fn(),
  ensureDefaultLineups: vi.fn(),
  getPlayers: vi.fn(),
  injurySnapshotFindFirst: vi.fn(),
  injuryEntryFindMany: vi.fn(),
  buildLeaguePlayerStatDatasetForTargets: vi.fn(),
  loadLeagueMatchupReadModel: vi.fn(),
}));

vi.mock('@/server/players/playerPoolReadModel', () => ({
  listLatestSeasonStatPlayers: mocks.getPlayers,
}));
vi.mock('@/lib/logger', () => ({ logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() } }));
vi.mock('@/server/leagues/defaultLineups', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/server/leagues/defaultLineups')>()),
  ensureDefaultLineups: mocks.ensureDefaultLineups,
}));
vi.mock('@/server/leagues/matchupReadModel', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/server/leagues/matchupReadModel')>()),
  loadLeagueMatchupReadModel: mocks.loadLeagueMatchupReadModel,
}));
vi.mock('@/server/leagues/playerMoveLock', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/server/leagues/playerMoveLock')>()),
  findPlayersLockedForMove: mocks.findPlayersLockedForMove,
}));
vi.mock('@/server/players/readModels/leaguePlayerStatReadModel', () => ({
  buildLeaguePlayerStatDatasetForTargets: mocks.buildLeaguePlayerStatDatasetForTargets,
}));

vi.mock('@/lib/serverAuth', () => ({
  getAuthenticatedUserId: mocks.getAuthenticatedUserId,
}));

vi.mock('@/server/leagues/membership', () => ({
  getLeagueMembershipAccess: mocks.getLeagueMembershipAccess,
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    league: { findUnique: mocks.leagueFindUnique },
    leagueRosterPlayer: { findMany: mocks.rosterFindMany },
    leagueLineup: { findFirst: mocks.lineupFindFirst, findMany: mocks.lineupFindMany },
    leagueStanding: { findMany: mocks.standingFindMany },
    $queryRaw: mocks.queryRaw,
    leagueMember: { findMany: mocks.memberFindMany, findFirst: mocks.memberFindFirst },
    leagueMatchup: { findFirst: mocks.matchupFindFirst },
    injuryListSnapshot: { findFirst: mocks.injurySnapshotFindFirst },
    injuryListEntry: { findMany: mocks.injuryEntryFindMany },
  },
}));

vi.mock('@/server/leagues/lineupService', () => ({
  createSetupLineupRoundContext: mocks.createSetupLineupRoundContext,
  loadMemberLineup: mocks.loadMemberLineup,
  loadMemberLineupRoundContext: mocks.loadMemberLineupRoundContext,
  loadRoundPlayerGameStarts: mocks.loadRoundPlayerGameStarts,
  loadRoundPlayerFixtures: mocks.loadRoundPlayerFixtures,
  normalizeLegacyBenchAssignments: mocks.normalizeLegacyBenchAssignments,
  resolveCurrentCompetitionRoundNumber: mocks.resolveCurrentCompetitionRoundNumber,
  resolveRequestedLineupRound: mocks.resolveRequestedLineupRound,
  saveMemberLineup: mocks.saveMemberLineup,
  synchronizeLineupPlayerLocks: mocks.synchronizeLineupPlayerLocks,
  loadLineupRoundSummaries: mocks.loadLineupRoundSummaries,
  resolveNextEditableRoundNumber: mocks.resolveNextEditableRoundNumber,
}));

import { logger } from '@/lib/logger';

import { GET, PATCH } from './route';

const params = { params: Promise.resolve({ id: 'league-1', round: '2' }) };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getAuthenticatedUserId.mockResolvedValue('user-1');
  mocks.getLeagueMembershipAccess.mockResolvedValue({
    isMember: true,
    memberId: 'member-1',
    canManage: false,
  });
  mocks.resolveRequestedLineupRound.mockReturnValue(2);
  mocks.loadMemberLineup.mockResolvedValue(null);
  mocks.leagueFindUnique.mockResolvedValue({
    activeSeasonId: 'season-1',
    id: 'league-1',
    ownerId: 'owner-1',
    settings: {
      competitionStatus: 'ACTIVE',
      competitionRulesJson: null,
      lineupSlotsJson: null,
    },
  });
  mocks.rosterFindMany.mockResolvedValue([]);
  mocks.loadMemberLineupRoundContext.mockResolvedValue({
    source: 'PUBLISHED',
    round: 2,
    aflRound: 17,
    phase: 'REGULAR',
    roundStatus: 'SCHEDULED',
    startsAt: new Date('2026-07-18T09:00:00.000Z'),
    fallbackLockAt: null,
    lockAt: null,
    lockState: 'OPEN',
    opponent: null,
  });
  mocks.queryRaw.mockResolvedValue([]);
  mocks.findPlayersLockedForMove.mockResolvedValue({ ok: true, lockedPlayers: [] });
  mocks.lineupFindFirst.mockResolvedValue(null);
  mocks.lineupFindMany.mockResolvedValue([]);
  mocks.normalizeLegacyBenchAssignments.mockImplementation(
    (players: Array<Record<string, unknown>>) =>
      players.map((player) => ({
        ...player,
        slot: player.slot === 'BENCH' ? 'INTERCHANGE' : player.slot,
      }))
  );
  mocks.loadRoundPlayerGameStarts.mockResolvedValue({
    ok: true,
    gameStartsByPlayerId: new Map(),
    timingStatus: 'PUBLISHED_PENDING',
  });
  mocks.synchronizeLineupPlayerLocks.mockResolvedValue(new Map());
  mocks.loadLineupRoundSummaries.mockResolvedValue([]);
  mocks.loadRoundPlayerFixtures.mockResolvedValue({ ok: true, fixturesByPlayerId: new Map() });
  mocks.standingFindMany.mockResolvedValue([]);
  mocks.memberFindMany.mockResolvedValue([]);
  mocks.matchupFindFirst.mockResolvedValue(null);
  mocks.loadLeagueMatchupReadModel.mockResolvedValue(null);
  mocks.ensureDefaultLineups.mockResolvedValue(0);
  mocks.getPlayers.mockResolvedValue([]);
  mocks.injurySnapshotFindFirst.mockResolvedValue(null);
  mocks.injuryEntryFindMany.mockResolvedValue([]);
  mocks.buildLeaguePlayerStatDatasetForTargets.mockReturnValue({
    context: {
      basis: 'PER_GAME',
      period: 'SEASON',
      season: 2026,
      availableSeasons: [2026],
      dataThrough: null,
    },
    columns: [],
    playersById: {},
  });
});

it('refuses to read or save a lineup for a caller with no active team in the league', async () => {
  mocks.getLeagueMembershipAccess.mockResolvedValue({ isMember: false, canManage: false });
  const url = 'http://localhost/api/leagues/league-1/lineups/2';

  expect((await GET(new NextRequest(url), params)).status).toBe(403);
  const patch = new NextRequest(url, { method: 'PATCH', body: JSON.stringify({ players: [] }) });
  expect((await PATCH(patch, params)).status).toBe(403);
  expect(mocks.loadMemberLineup).not.toHaveBeenCalled();
  expect(mocks.saveMemberLineup).not.toHaveBeenCalled();
});

describe('lineup round route timing failures', () => {
  it('reads game times and fixtures for the round season, not the calendar year', async () => {
    mocks.leagueFindUnique.mockResolvedValue({
      activeSeasonId: 'season-1',
      id: 'league-1',
      ownerId: 'owner-1',
      settings: {
        competitionStatus: 'ACTIVE',
        competitionRulesJson: { lockPolicy: 'INDIVIDUAL_GAME_START' },
        lineupSlotsJson: null,
      },
    });
    mocks.loadMemberLineupRoundContext.mockResolvedValue({
      source: 'PUBLISHED',
      round: 2,
      aflRound: 17,
      seasonYear: 2025,
      phase: 'REGULAR',
      roundStatus: 'SCHEDULED',
      startsAt: new Date('2099-07-18T09:00:00.000Z'),
      fallbackLockAt: null,
      lockAt: null,
      lockState: 'OPEN',
      opponent: null,
    });

    const response = await GET(
      new NextRequest('http://localhost/api/leagues/league-1/lineups/2'),
      params
    );

    expect(response.status).toBe(200);
    expect(mocks.loadRoundPlayerGameStarts).toHaveBeenCalledWith(
      expect.objectContaining({ aflRound: 17, season: 2025 })
    );
    expect(mocks.loadRoundPlayerFixtures).toHaveBeenCalledWith(
      expect.objectContaining({ aflRound: 17, season: 2025 })
    );
  });

  it('still saves player locks when the ladder cannot be read', async () => {
    mocks.leagueFindUnique.mockResolvedValue({
      activeSeasonId: 'season-1',
      id: 'league-1',
      ownerId: 'owner-1',
      settings: {
        competitionStatus: 'ACTIVE',
        competitionRulesJson: { lockPolicy: 'INDIVIDUAL_GAME_START' },
        lineupSlotsJson: null,
      },
    });
    mocks.loadMemberLineup.mockResolvedValue({ id: 'lineup-1', round: 2, players: [] });
    const gameStartsByPlayerId = new Map([['player-1', new Date('2026-07-18T09:00:00.000Z')]]);
    mocks.loadRoundPlayerGameStarts.mockImplementation(async () => {
      // The ladder read has already failed by the time the game times arrive.
      await new Promise((resolve) => setTimeout(resolve, 0));
      return { ok: true, gameStartsByPlayerId, timingStatus: 'AVAILABLE' };
    });
    mocks.standingFindMany.mockRejectedValue(new Error('connection refused'));

    const response = await GET(
      new NextRequest('http://localhost/api/leagues/league-1/lineups/2'),
      params
    );
    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({ error: 'Could not load lineup' });

    await vi.waitFor(() =>
      expect(mocks.synchronizeLineupPlayerLocks).toHaveBeenCalledWith({
        players: [],
        gameStartsByPlayerId,
        persist: true,
      })
    );
  });

  it('returns 503 when a PATCH cannot verify official timing', async () => {
    mocks.saveMemberLineup.mockResolvedValue({
      ok: false,
      code: 'TIMING_UNAVAILABLE',
      errors: ['Official AFL match timing is temporarily unavailable.'],
    });
    const request = new NextRequest('http://localhost/api/leagues/league-1/lineups/2', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ players: [] }),
    });

    const response = await PATCH(request, params);

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({
      error: 'Lineup timing unavailable',
      code: 'TIMING_UNAVAILABLE',
      details: ['Official AFL match timing is temporarily unavailable.'],
    });
  });

  it('keeps GET working without official timing but never presents a started round as unlocked', async () => {
    mocks.loadMemberLineupRoundContext.mockResolvedValue({
      source: 'PUBLISHED',
      round: 2,
      aflRound: 17,
      phase: 'REGULAR',
      roundStatus: 'SCHEDULED',
      startsAt: new Date('2026-01-01T09:00:00.000Z'),
      fallbackLockAt: null,
      lockAt: null,
      lockState: 'OPEN',
      opponent: null,
    });
    mocks.rosterFindMany.mockResolvedValue([
      { playerId: 'player-1', player: { name: 'Player One', club: 'GWS', position: 'MID' } },
    ]);
    mocks.lineupFindFirst.mockResolvedValue({
      id: 'prior-lineup',
      round: 1,
      lockedAt: null,
      players: [
        {
          id: 'assignment-1',
          playerId: 'player-1',
          slot: 'INTERCHANGE',
          slotIndex: 0,
          lockedAt: null,
          player: { id: 'player-1', name: 'Player One', club: 'GWS', position: 'MID' },
        },
      ],
    });
    mocks.loadRoundPlayerGameStarts.mockResolvedValue({
      ok: false,
      error: 'Official AFL match timing is temporarily unavailable.',
    });

    const response = await GET(
      new NextRequest('http://localhost/api/leagues/league-1/lineups/2'),
      params
    );

    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.data.timingStatus).toBe('UNAVAILABLE');
    expect(body.data.context.lockState).toBe('TIMING_UNAVAILABLE');
    expect(body.data.rosterPlayers).toEqual([
      {
        playerId: 'player-1',
        name: 'Player One',
        position: 'MID',
        club: 'GWS',
        gameStartsAt: null,
        opponent: null,
        isHome: null,
        bye: false,
        injury: null,
        dropLockedReason: null,
      },
    ]);
    expect(mocks.synchronizeLineupPlayerLocks).not.toHaveBeenCalled();
  });

  it('rejects a PATCH without a players list instead of clearing the lineup', async () => {
    const request = new NextRequest('http://localhost/api/leagues/league-1/lineups/2', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({}),
    });

    const response = await PATCH(request, params);

    expect(response.status).toBe(400);
    expect(mocks.saveMemberLineup).not.toHaveBeenCalled();
  });
});

describe('round resolution and default lineups', () => {
  it('resolves "next" to the next editable round from one read of the rounds', async () => {
    const summary = {
      round: 5,
      aflRound: 17,
      seasonYear: 2026,
      phase: 'REGULAR',
      status: 'SCHEDULED',
      startsAt: null,
      endsAt: null,
      lockAt: null,
      lockState: 'OPEN',
    };
    mocks.loadLineupRoundSummaries.mockResolvedValue([summary]);
    mocks.resolveNextEditableRoundNumber.mockResolvedValue(5);
    mocks.resolveRequestedLineupRound.mockReturnValue(5);

    const response = await GET(
      new NextRequest('http://localhost/api/leagues/league-1/lineups/next'),
      { params: Promise.resolve({ id: 'league-1', round: 'next' }) }
    );

    expect((await response.json()).data.rounds).toEqual([summary]);
    expect(mocks.loadLineupRoundSummaries).toHaveBeenCalledTimes(1);
    expect(mocks.resolveNextEditableRoundNumber).toHaveBeenCalledWith(
      'league-1',
      expect.any(Date),
      [summary]
    );
    expect(mocks.resolveRequestedLineupRound).toHaveBeenCalledWith({
      requestedRound: 'next',
      publishedCurrentRound: 5,
    });
  });

  it('saves the default lineup once the round has started', async () => {
    mocks.loadMemberLineupRoundContext.mockResolvedValue({
      source: 'PUBLISHED',
      round: 2,
      aflRound: 17,
      phase: 'REGULAR',
      roundStatus: 'LOCKED',
      startsAt: new Date('2026-01-01T09:00:00.000Z'),
      fallbackLockAt: null,
      lockAt: null,
      lockState: 'LOCKED',
      opponent: null,
    });
    mocks.ensureDefaultLineups.mockResolvedValue(1);
    mocks.loadMemberLineup.mockResolvedValueOnce(null).mockResolvedValueOnce({
      id: 'lineup-2',
      round: 2,
      lockedAt: null,
      players: [],
    });

    const response = await GET(
      new NextRequest('http://localhost/api/leagues/league-1/lineups/2'),
      params
    );
    const body = await response.json();

    expect(mocks.ensureDefaultLineups).toHaveBeenCalledWith({
      leagueId: 'league-1',
      round: 2,
      memberIds: ['member-1'],
      now: expect.any(Date),
    });
    expect(body.data.savedRound).toBe(2);
    expect(body.data.carriedFromRound).toBeNull();
  });
});

describe('players who left the squad', () => {
  it('describes one who had already played, so the page can show his spot as taken', async () => {
    const row = (playerId: string, slotIndex: number) => ({
      id: `row-${playerId}`,
      playerId,
      slot: 'MID',
      slotIndex,
      lockedAt: null,
      player: { id: playerId, name: `Name ${playerId}`, club: 'GWS', position: 'MID' },
    });
    mocks.loadMemberLineup.mockResolvedValue({
      id: 'lineup-2',
      round: 2,
      lockedAt: null,
      players: [row('played', 0), row('never-played', 1), row('in-squad', 2)],
    });
    mocks.rosterFindMany.mockResolvedValue([row('in-squad', 2)]);
    const gameStart = new Date('2026-07-18T09:00:00.000Z');
    mocks.synchronizeLineupPlayerLocks.mockResolvedValue(
      new Map([
        ['played', gameStart],
        ['in-squad', gameStart],
      ])
    );

    const response = await GET(
      new NextRequest('http://localhost/api/leagues/league-1/lineups/2'),
      params
    );
    const body = await response.json();

    expect(body.data.departedPlayers).toEqual([
      expect.objectContaining({ playerId: 'played', name: 'Name played', position: 'MID' }),
    ]);
    expect(body.data.rosterPlayers.map((p: { playerId: string }) => p.playerId)).toEqual([
      'in-squad',
    ]);
  });

  it('describes one who left after the whole lineup locked, even before his game', async () => {
    const player = { id: 'left', name: 'Name left', club: 'GWS', position: 'MID' };
    mocks.loadMemberLineupRoundContext.mockResolvedValue({
      source: 'PUBLISHED',
      round: 2,
      aflRound: 17,
      phase: 'REGULAR',
      roundStatus: 'LOCKED',
      startsAt: new Date('2026-01-01T09:00:00.000Z'),
      fallbackLockAt: null,
      lockAt: null,
      lockState: 'LOCKED',
      opponent: null,
    });
    mocks.loadMemberLineup.mockResolvedValue({
      id: 'lineup-2',
      round: 2,
      lockedAt: null,
      players: [
        { id: 'row-left', playerId: 'left', slot: 'MID', slotIndex: 0, lockedAt: null, player },
      ],
    });
    mocks.rosterFindMany.mockResolvedValue([]);
    mocks.synchronizeLineupPlayerLocks.mockResolvedValue(new Map());

    const response = await GET(
      new NextRequest('http://localhost/api/leagues/league-1/lineups/2'),
      params
    );
    const body = await response.json();

    expect(body.data.departedPlayers).toEqual([
      expect.objectContaining({ playerId: 'left', name: 'Name left' }),
    ]);
  });
});

describe('carried lineup normalization', () => {
  it('normalizes BENCH and clears stale prior-round locks throughout the payload', async () => {
    const staleLockedAt = new Date('2026-07-10T09:00:00.000Z');
    mocks.lineupFindFirst.mockResolvedValue({
      id: 'prior-lineup',
      round: 1,
      lockedAt: staleLockedAt,
      players: [
        {
          id: 'assignment-1',
          playerId: 'player-1',
          slot: 'BENCH',
          slotIndex: 0,
          lockedAt: staleLockedAt,
          player: { id: 'player-1', name: 'Player One', club: 'GWS', position: 'MID' },
        },
      ],
    });

    const response = await GET(
      new NextRequest('http://localhost/api/leagues/league-1/lineups/2'),
      params
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.data.carriedFromRound).toBe(1);
    expect(body.data.lineup.lockedAt).toBeNull();
    expect(body.data.lineup.players[0]).toMatchObject({
      slot: 'INTERCHANGE',
      lockedAt: null,
    });
    expect(
      body.data.players.every((player: { lockedAt: unknown }) => player.lockedAt === null)
    ).toBe(true);
    expect(mocks.synchronizeLineupPlayerLocks).not.toHaveBeenCalled();
  });

  it('offers a lineup picked by position when nothing is saved or carried', async () => {
    mocks.leagueFindUnique.mockResolvedValue({
      activeSeasonId: 'season-1',
      id: 'league-1',
      ownerId: 'owner-1',
      settings: {
        competitionStatus: 'ACTIVE',
        competitionRulesJson: null,
        lineupSlotsJson: { DEF: 1, MID: 1, RUC: 0, FWD: 0, UTIL: 0 },
      },
    });
    mocks.loadMemberLineupRoundContext.mockResolvedValue({
      source: 'PUBLISHED',
      round: 2,
      aflRound: 17,
      phase: 'REGULAR',
      roundStatus: 'SCHEDULED',
      startsAt: new Date('2099-07-18T09:00:00.000Z'),
      fallbackLockAt: null,
      lockAt: null,
      lockState: 'OPEN',
      opponent: null,
    });
    mocks.rosterFindMany.mockResolvedValue([
      { playerId: 'mid', player: { name: 'Mid', club: 'GWS', position: 'MID' } },
      { playerId: 'def', player: { name: 'Def', club: 'GWS', position: 'DEF' } },
    ]);

    const response = await GET(
      new NextRequest('http://localhost/api/leagues/league-1/lineups/2'),
      params
    );
    const body = await response.json();

    expect(body.data.defaultSource).toBe('AUTO');
    expect(body.data.savedRound).toBeNull();
    expect(body.data.players).toEqual(
      expect.arrayContaining([
        { playerId: 'def', slot: 'DEF', slotIndex: 0, lockedAt: null },
        { playerId: 'mid', slot: 'MID', slotIndex: 0, lockedAt: null },
      ])
    );
    expect(mocks.ensureDefaultLineups).not.toHaveBeenCalled();
  });
});

describe('squad fixture context', () => {
  it("adds each player's AFL opponent, bye, injury and both teams' records", async () => {
    mocks.loadMemberLineupRoundContext.mockResolvedValue({
      source: 'PUBLISHED',
      round: 2,
      aflRound: 17,
      phase: 'REGULAR',
      roundStatus: 'SCHEDULED',
      startsAt: new Date('2099-07-18T09:00:00.000Z'),
      fallbackLockAt: null,
      lockAt: null,
      lockState: 'OPEN',
      opponent: { id: 'member-2', teamName: 'Beta FC' },
    });
    mocks.rosterFindMany.mockResolvedValue([
      { playerId: 'player-1', player: { name: 'Player One', club: 'GWS', position: 'MID' } },
      { playerId: 'player-2', player: { name: 'Player Two', club: 'Sydney', position: 'FWD' } },
    ]);
    mocks.loadRoundPlayerFixtures.mockResolvedValue({
      ok: true,
      fixturesByPlayerId: new Map([
        [
          'player-1',
          {
            startsAt: new Date('2099-07-18T09:30:00.000Z'),
            opponent: 'Collingwood',
            isHome: true,
            bye: false,
            status: 'scheduled',
          },
        ],
        ['player-2', { startsAt: null, opponent: null, isHome: null, bye: true, status: null }],
      ]),
    });
    // A player-feed injury no longer counts; only the injury list snapshot does.
    mocks.getPlayers.mockResolvedValue([{ id: 'player-1', name: 'Player One', injury: 'Knee' }]);
    mocks.injurySnapshotFindFirst.mockResolvedValue({ id: 'snapshot-1', confirmedAt: new Date() });
    mocks.injuryEntryFindMany.mockResolvedValue([
      { playerId: 'player-2', status: 'WEEKS', injuryRaw: 'Hamstring', returnRaw: '2-3 weeks' },
    ]);
    mocks.memberFindMany.mockResolvedValue([
      { id: 'member-1', teamName: 'Alpha FC', teamLogoUrl: null, draftSlot: 1 },
      { id: 'member-2', teamName: 'Beta FC', teamLogoUrl: null, draftSlot: 2 },
    ]);
    mocks.standingFindMany.mockResolvedValue([
      {
        id: 's1',
        memberId: 'member-1',
        wins: 1,
        losses: 2,
        draws: 0,
        categoryWins: 10,
        categoryLosses: 17,
        categoryDraws: 0,
        pointsFor: 0,
        pointsAgainst: 0,
      },
      {
        id: 's2',
        memberId: 'member-2',
        wins: 3,
        losses: 0,
        draws: 0,
        categoryWins: 20,
        categoryLosses: 7,
        categoryDraws: 0,
        pointsFor: 0,
        pointsAgainst: 0,
      },
    ]);

    const response = await GET(
      new NextRequest('http://localhost/api/leagues/league-1/lineups/2'),
      params
    );
    const body = await response.json();

    expect(body.data.rosterPlayers).toEqual([
      expect.objectContaining({
        playerId: 'player-1',
        opponent: 'Collingwood',
        isHome: true,
        bye: false,
        gameStartsAt: '2099-07-18T09:30:00.000Z',
        injury: null,
      }),
      expect.objectContaining({
        playerId: 'player-2',
        bye: true,
        injury: { label: 'Hamstring (2-3 weeks)', blocksSelection: true },
      }),
    ]);
    expect(body.data.team).toMatchObject({
      teamName: 'Alpha FC',
      record: { wins: 1, losses: 2, draws: 0 },
      rank: 2,
    });
    expect(body.data.opponentTeam).toMatchObject({ teamName: 'Beta FC', rank: 1, teams: 2 });
  });

  it('splits level teams on the tie-break category, as the Standings tab does', async () => {
    const level = {
      wins: 2,
      losses: 1,
      draws: 0,
      categoryWins: 14,
      categoryLosses: 13,
      categoryDraws: 0,
      pointsFor: 0,
      pointsAgainst: 0,
    };
    mocks.memberFindMany.mockResolvedValue([
      { id: 'member-1', teamName: 'Alpha FC', teamLogoUrl: null, draftSlot: 1 },
      { id: 'member-2', teamName: 'Beta FC', teamLogoUrl: null, draftSlot: 2 },
    ]);
    mocks.standingFindMany.mockResolvedValue([
      { id: 's1', memberId: 'member-1', ...level },
      { id: 's2', memberId: 'member-2', ...level },
    ]);
    mocks.queryRaw.mockResolvedValue([
      { memberId: 'member-1', category: 'goals', stored: [[9, null]] },
      { memberId: 'member-2', category: 'goals', stored: [[30, null]] },
    ]);

    const response = await GET(
      new NextRequest('http://localhost/api/leagues/league-1/lineups/2'),
      params
    );

    expect((await response.json()).data.team).toMatchObject({ teamName: 'Alpha FC', rank: 2 });
  });

  it('says who cannot be dropped while the round before is being played, and works without it', async () => {
    mocks.loadMemberLineupRoundContext.mockResolvedValue({
      source: 'PUBLISHED',
      round: 2,
      aflRound: 17,
      phase: 'REGULAR',
      roundStatus: 'SCHEDULED',
      startsAt: new Date('2099-07-18T09:00:00.000Z'),
      fallbackLockAt: null,
      lockAt: null,
      lockState: 'OPEN',
      opponent: null,
    });
    mocks.rosterFindMany.mockResolvedValue([
      { playerId: 'player-1', player: { name: 'Player One', club: 'GWS', position: 'MID' } },
      { playerId: 'player-2', player: { name: 'Player Two', club: 'Sydney', position: 'FWD' } },
    ]);
    const reasons = async () => {
      const response = await GET(
        new NextRequest('http://localhost/api/leagues/league-1/lineups/2'),
        params
      );
      return (await response.json()).data.rosterPlayers.map(
        (row: { dropLockedReason: string | null }) => row.dropLockedReason
      );
    };
    mocks.findPlayersLockedForMove.mockResolvedValue({
      ok: true,
      lockedPlayers: [{ playerId: 'player-1', name: 'Player One' }],
    });
    expect(await reasons()).toEqual([
      "Player One's game has started; he can be dropped after the round ends.",
      null,
    ]);

    mocks.findPlayersLockedForMove.mockRejectedValue(new Error('No match times'));
    expect(await reasons()).toEqual([null, null]);
  });

  it('reads the injury list while the player feed is still loading', async () => {
    let releasePlayers!: (players: unknown[]) => void;
    mocks.getPlayers.mockReturnValue(
      new Promise((resolve) => {
        releasePlayers = resolve;
      })
    );

    const pending = GET(new NextRequest('http://localhost/api/leagues/league-1/lineups/2'), params);
    await vi.waitFor(() => expect(mocks.injurySnapshotFindFirst).toHaveBeenCalledTimes(1));
    expect(mocks.getPlayers).toHaveBeenCalledTimes(1);
    releasePlayers([]);

    expect((await pending).status).toBe(200);
  });

  it('shows every player as available when the injury list cannot be read', async () => {
    mocks.rosterFindMany.mockResolvedValue([
      { playerId: 'player-1', player: { name: 'Player One', club: 'GWS', position: 'MID' } },
    ]);
    mocks.injurySnapshotFindFirst.mockRejectedValue(new Error('connection refused'));

    const response = await GET(
      new NextRequest('http://localhost/api/leagues/league-1/lineups/2'),
      params
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.data.rosterPlayers).toEqual([
      expect.objectContaining({ playerId: 'player-1', injury: null }),
    ]);
    const injuryWarnings = vi
      .mocked(logger.warn)
      .mock.calls.filter(([message]) => message === 'Injury list unavailable');
    expect(injuryWarnings).toEqual([
      [
        'Injury list unavailable',
        {
          leagueId: 'league-1',
          round: 2,
          scope: 'lineup page',
          reason: 'error',
          error: 'connection refused',
        },
      ],
    ]);
  });
});

describe('matchup comparison payload', () => {
  it('computes opponent starter averages with volume-weighted pooled DE% when OPEN', async () => {
    mocks.leagueFindUnique.mockResolvedValue({
      activeSeasonId: 'season-1',
      id: 'league-1',
      ownerId: 'owner-1',
      categoriesJson: ['goals', 'clangers', 'disposalEffPct'],
      settings: {
        competitionStatus: 'ACTIVE',
        competitionRulesVersion: 1,
        competitionRulesJson: null,
        categoryDirectionsJson: { clangers: 'LOW_WINS' },
        lineupSlotsJson: null,
      },
    });
    mocks.loadMemberLineupRoundContext.mockResolvedValue({
      source: 'PUBLISHED',
      round: 2,
      aflRound: 17,
      phase: 'REGULAR',
      roundStatus: 'SCHEDULED',
      startsAt: new Date('2099-07-18T09:00:00.000Z'),
      fallbackLockAt: null,
      lockAt: null,
      lockState: 'OPEN',
      opponent: { id: 'member-2', teamName: 'Hard Ball Gets' },
    });
    mocks.lineupFindMany.mockImplementation(async ({ where }: { where: { memberId: string } }) =>
      where.memberId === 'member-2'
        ? [
            {
              id: 'opp-lineup-2',
              round: 2,
              players: [
                {
                  id: 'opp-1',
                  playerId: 'opp-p1',
                  slot: 'MID',
                  slotIndex: 0,
                  lockedAt: null,
                  player: { id: 'opp-p1', name: 'Opp One', club: 'GWS', position: 'MID' },
                },
                {
                  id: 'opp-2',
                  playerId: 'opp-p2',
                  slot: 'FWD',
                  slotIndex: 0,
                  lockedAt: null,
                  player: { id: 'opp-p2', name: 'Opp Two', club: 'Sydney', position: 'FWD' },
                },
                {
                  id: 'opp-3',
                  playerId: 'opp-p3',
                  slot: 'INTERCHANGE',
                  slotIndex: 0,
                  lockedAt: null,
                  player: { id: 'opp-p3', name: 'Opp Sub', club: 'Geelong', position: 'DEF' },
                },
              ],
            },
          ]
        : []
    );
    mocks.getPlayers.mockResolvedValue([{ id: 'opp-p1' }, { id: 'opp-p2' }]);
    mocks.buildLeaguePlayerStatDatasetForTargets.mockReturnValue({
      context: {
        basis: 'PER_GAME',
        period: 'SEASON',
        season: 2026,
        availableSeasons: [2026],
        dataThrough: '2026-07-01',
      },
      columns: [
        { key: 'goals', label: 'Goals', shortLabel: 'G', format: 'number', direction: 'HIGH_WINS' },
        {
          key: 'clangers',
          label: 'Clangers',
          shortLabel: 'CG',
          format: 'number',
          direction: 'LOW_WINS',
        },
        {
          key: 'disposalEffPct',
          label: 'Disposal Efficiency %',
          shortLabel: 'DE%',
          format: 'percentage',
          direction: 'HIGH_WINS',
        },
      ],
      playersById: {
        'opp-p1': {
          gamesPlayed: 10,
          values: { goals: 1.5, clangers: 2, disposalEffPct: 80 },
          ratioInputs: { disposalEffPct: { numerator: 20, denominator: 25 } },
        },
        'opp-p2': {
          gamesPlayed: 10,
          values: { goals: 2, clangers: 1.5, disposalEffPct: 50 },
          ratioInputs: { disposalEffPct: { numerator: 5, denominator: 10 } },
        },
        'opp-p3': {
          gamesPlayed: 10,
          values: { goals: 9, clangers: 9, disposalEffPct: 10 },
          ratioInputs: { disposalEffPct: { numerator: 1, denominator: 10 } },
        },
      },
    });

    const response = await GET(
      new NextRequest('http://localhost/api/leagues/league-1/lineups/2'),
      params
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.data.matchupComparison).toEqual({
      mode: 'open',
      opponentName: 'Hard Ball Gets',
      categories: [
        {
          key: 'goals',
          label: 'Goals',
          shortLabel: 'G',
          direction: 'HIGH_WINS',
          yourValue: null,
          opponentValue: 3.5,
        },
        {
          key: 'clangers',
          label: 'Clangers',
          shortLabel: 'CG',
          direction: 'LOW_WINS',
          yourValue: null,
          opponentValue: 3.5,
        },
        {
          key: 'disposalEffPct',
          label: 'Disposal Efficiency %',
          shortLabel: 'DE%',
          direction: 'HIGH_WINS',
          yourValue: null,
          // Volume-weighted pooled DE%: (20 + 5) / (25 + 10) * 100, excluding INTERCHANGE opp-p3.
          opponentValue: (25 / 35) * 100,
        },
      ],
    });
  });

  it('returns stored round category totals oriented to the viewer once the matchup is FINAL', async () => {
    mocks.leagueFindUnique.mockResolvedValue({
      activeSeasonId: 'season-1',
      id: 'league-1',
      ownerId: 'owner-1',
      categoriesJson: ['goals', 'clangers', 'disposalEffPct'],
      settings: {
        competitionStatus: 'ACTIVE',
        competitionRulesVersion: 2,
        competitionRulesJson: null,
        categoryDirectionsJson: { clangers: 'LOW_WINS' },
        lineupSlotsJson: null,
      },
    });
    mocks.loadMemberLineupRoundContext.mockResolvedValue({
      source: 'PUBLISHED',
      round: 2,
      aflRound: 17,
      phase: 'REGULAR',
      roundStatus: 'LOCKED',
      startsAt: new Date('2026-01-01T09:00:00.000Z'),
      fallbackLockAt: null,
      lockAt: null,
      lockState: 'LOCKED',
      opponent: { id: 'member-2', teamName: 'Hard Ball Gets' },
    });
    // Viewer (member-1) is the away team here, so awayValue is yourValue.
    mocks.matchupFindFirst.mockResolvedValue({
      id: 'matchup-1',
      status: 'FINAL',
      homeMemberId: 'member-2',
      awayMemberId: 'member-1',
      scores: [
        {
          memberId: 'member-2',
          categoriesJson: [
            {
              category: 'goals',
              homeValue: 10,
              awayValue: 14,
              direction: 'HIGH_WINS',
              winner: 'away',
            },
            {
              category: 'clangers',
              homeValue: 18,
              awayValue: 22,
              direction: 'LOW_WINS',
              winner: 'home',
            },
            {
              category: 'disposalEffPct',
              homeValue: 74.5,
              awayValue: 74.5,
              direction: 'HIGH_WINS',
              winner: 'draw',
            },
          ],
        },
      ],
    });

    const response = await GET(
      new NextRequest('http://localhost/api/leagues/league-1/lineups/2'),
      params
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(mocks.matchupFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          AND: expect.arrayContaining([
            expect.objectContaining({ leagueId: 'league-1', fixtureVersion: 2 }),
          ]),
        }),
      })
    );
    expect(body.data.matchupComparison).toEqual({
      mode: 'live',
      opponentName: 'Hard Ball Gets',
      categories: [
        {
          key: 'goals',
          label: 'Goals',
          shortLabel: 'G',
          direction: 'HIGH_WINS',
          yourValue: 14,
          opponentValue: 10,
          result: 'won',
        },
        {
          key: 'clangers',
          label: 'Clangers',
          shortLabel: 'CG',
          direction: 'LOW_WINS',
          yourValue: 22,
          opponentValue: 18,
          result: 'lost',
        },
        {
          key: 'disposalEffPct',
          label: 'Disposal Efficiency %',
          shortLabel: 'DE%',
          direction: 'HIGH_WINS',
          yourValue: 74.5,
          opponentValue: 74.5,
          result: 'drawn',
        },
      ],
    });
    expect(mocks.loadLeagueMatchupReadModel).not.toHaveBeenCalled();
  });

  it('fails closed to null when the opponent has no squad (OPEN) or there is no matchup (LIVE)', async () => {
    mocks.loadMemberLineupRoundContext.mockResolvedValue({
      source: 'PUBLISHED',
      round: 2,
      aflRound: 17,
      phase: 'REGULAR',
      roundStatus: 'SCHEDULED',
      startsAt: new Date('2099-07-18T09:00:00.000Z'),
      fallbackLockAt: null,
      lockAt: null,
      lockState: 'OPEN',
      opponent: { id: 'member-2', teamName: 'Hard Ball Gets' },
    });

    const openResponse = await GET(
      new NextRequest('http://localhost/api/leagues/league-1/lineups/2'),
      params
    );
    expect((await openResponse.json()).data.matchupComparison).toBeNull();

    mocks.loadMemberLineupRoundContext.mockResolvedValue({
      source: 'PUBLISHED',
      round: 2,
      aflRound: 17,
      phase: 'REGULAR',
      roundStatus: 'LOCKED',
      startsAt: new Date('2026-01-01T09:00:00.000Z'),
      fallbackLockAt: null,
      lockAt: null,
      lockState: 'LOCKED',
      opponent: { id: 'member-2', teamName: 'Hard Ball Gets' },
    });

    const liveResponse = await GET(
      new NextRequest('http://localhost/api/leagues/league-1/lineups/2'),
      params
    );
    expect((await liveResponse.json()).data.matchupComparison).toBeNull();
  });
});

describe('opponent team before the round starts', () => {
  const VIEWER = 'member-1';
  const OPPONENT = 'member-2';
  const goalsPerGame: Record<string, number> = {
    mine: 1,
    traded: 50,
    'opp-fwd': 2,
    'opp-mid': 3,
    'opp-mid-2': 1,
    'opp-spare': 0.5,
    'opp-injured': 40,
    'opp-bye': 30,
  };
  type SquadRow = ReturnType<typeof squadRow>;
  type StoredLineup = {
    id: string;
    memberId: string;
    round: number;
    lockedAt: null;
    autosubs?: unknown[];
    players: Array<SquadRow & { id: string; slot: string; slotIndex: number; lockedAt: null }>;
  };

  function squadRow(playerId: string, position: string) {
    return {
      playerId,
      player: { id: playerId, name: `Name ${playerId}`, club: 'GWS', position },
    };
  }

  const lineupRow = (row: SquadRow, slot: string, slotIndex = 0) => ({
    ...row,
    id: `row-${row.playerId}`,
    slot,
    slotIndex,
    lockedAt: null,
  });

  const lineupOf = (
    memberId: string,
    round: number,
    players: StoredLineup['players']
  ): StoredLineup => ({ id: `${memberId}-${round}`, memberId, round, lockedAt: null, players });

  /** One spot of each kind; the stat columns come from the real read model. */
  async function open({
    squads,
    lineups = [],
    hasOpponent = true,
  }: {
    squads: Record<string, SquadRow[]>;
    lineups?: StoredLineup[];
    hasOpponent?: boolean;
  }) {
    const actual = await vi.importActual<
      typeof import('@/server/players/readModels/leaguePlayerStatReadModel')
    >('@/server/players/readModels/leaguePlayerStatReadModel');
    mocks.buildLeaguePlayerStatDatasetForTargets.mockImplementation(
      actual.buildLeaguePlayerStatDatasetForTargets
    );
    mocks.leagueFindUnique.mockResolvedValue({
      activeSeasonId: 'season-1',
      id: 'league-1',
      ownerId: 'owner-1',
      categoriesJson: ['goals'],
      settings: {
        competitionStatus: 'ACTIVE',
        competitionRulesVersion: 1,
        competitionRulesJson: { interchangeSlots: 1 },
        lineupSlotsJson: { DEF: 1, MID: 1, RUC: 1, FWD: 1, UTIL: 1 },
      },
    });
    mocks.loadMemberLineupRoundContext.mockResolvedValue({
      source: 'PUBLISHED',
      round: 5,
      aflRound: 17,
      phase: 'REGULAR',
      roundStatus: 'SCHEDULED',
      startsAt: new Date('2099-07-18T09:00:00.000Z'),
      fallbackLockAt: null,
      lockAt: null,
      lockState: 'OPEN',
      opponent: hasOpponent ? { id: OPPONENT, teamName: 'Beta FC' } : null,
    });
    mocks.resolveRequestedLineupRound.mockReturnValue(5);
    mocks.rosterFindMany.mockImplementation(
      async ({ where }: { where: { memberId: string } }) => squads[where.memberId] ?? []
    );
    // Both ways to read a stored lineup answer from the same rows, newest first.
    const stored = [...lineups].sort((left, right) => right.round - left.round);
    mocks.loadMemberLineup.mockImplementation(
      async ({ memberId, round }: { memberId: string; round: number }) =>
        stored.find((row) => row.memberId === memberId && row.round === round) ?? null
    );
    const matching = ({
      where,
    }: {
      where: { memberId: string; round: { lt?: number; lte?: number } };
    }) =>
      stored.filter(
        (row) =>
          row.memberId === where.memberId &&
          (where.round.lt === undefined || row.round < where.round.lt) &&
          (where.round.lte === undefined || row.round <= where.round.lte)
      );
    mocks.lineupFindFirst.mockImplementation(
      async (query: Parameters<typeof matching>[0]) => matching(query)[0] ?? null
    );
    mocks.lineupFindMany.mockImplementation(
      async (query: Parameters<typeof matching>[0] & { take?: number }) =>
        matching(query).slice(0, query.take)
    );
    mocks.getPlayers.mockImplementation(async (ids: string[]) =>
      ids.map((id) => ({
        id,
        name: `Name ${id}`,
        statsBySeason: {
          2026: {
            games: 10,
            dataThrough: null,
            stats: { goals: goalsPerGame[id] },
            basisByStat: { goals: 'PER_GAME' },
          },
        },
      }))
    );
    mocks.loadRoundPlayerFixtures.mockImplementation(
      async ({ players }: { players: Array<{ playerId: string }> }) => ({
        ok: true,
        fixturesByPlayerId: new Map(
          players
            .filter((player) => player.playerId === 'opp-bye')
            .map((player) => [
              player.playerId,
              { startsAt: null, opponent: null, isHome: null, bye: true, status: null },
            ])
        ),
      })
    );
    mocks.injurySnapshotFindFirst.mockResolvedValue({ id: 'snapshot-1', confirmedAt: new Date() });
    mocks.injuryEntryFindMany.mockResolvedValue([
      { playerId: 'opp-injured', status: 'WEEKS', injuryRaw: 'Knee', returnRaw: '4 weeks' },
    ]);

    const response = await GET(
      new NextRequest('http://localhost/api/leagues/league-1/lineups/5'),
      params
    );
    expect(response.status).toBe(200);
    return (await response.json()).data;
  }

  const opponentGoals = (data: {
    matchupComparison: { categories: Array<{ key: string; opponentValue: number | null }> } | null;
  }) => data.matchupComparison?.categories.find((row) => row.key === 'goals')?.opponentValue;

  const traded = squadRow('traded', 'MID');
  const oppFwd = squadRow('opp-fwd', 'FWD');
  const oppMid = squadRow('opp-mid', 'MID');
  const oppMid2 = squadRow('opp-mid-2', 'MID');
  const oppSpare = squadRow('opp-spare', 'MID');
  const roundFour = lineupOf(OPPONENT, 4, [lineupRow(traded, 'MID'), lineupRow(oppFwd, 'FWD')]);

  it('leaves out a player the opponent no longer owns and counts his replacement', async () => {
    const data = await open({
      squads: { [VIEWER]: [traded], [OPPONENT]: [oppFwd, oppSpare, oppMid2, oppMid] },
      lineups: [roundFour],
    });

    // The kept forward (2), then the best midfielder (3) and the next best at utility (1). The
    // fourth player is on the interchange, which does not count.
    expect(opponentGoals(data)).toBe(6);
  });

  it('starts both teams from what each coach picked, not from last round’s autosubs', async () => {
    const mine = squadRow('mine', 'MID');
    const mySub = squadRow('my-sub', 'MID');
    const autosub = (outgoingPlayerId: string, replacementPlayerId: string) => ({
      outgoingPlayerId,
      replacementPlayerId,
      outgoingSlot: 'UTIL',
      outgoingSlotIndex: 0,
      interchangeSlotIndex: 0,
      resolvedAt: new Date('2026-07-13T00:00:00.000Z'),
    });
    const data = await open({
      squads: { [VIEWER]: [mine, mySub], [OPPONENT]: [oppMid, oppMid2] },
      lineups: [
        {
          ...lineupOf(VIEWER, 4, [lineupRow(mySub, 'UTIL'), lineupRow(mine, 'INTERCHANGE')]),
          autosubs: [autosub('mine', 'my-sub')],
        },
        {
          ...lineupOf(OPPONENT, 4, [lineupRow(oppMid2, 'UTIL'), lineupRow(oppMid, 'INTERCHANGE')]),
          autosubs: [autosub('opp-mid', 'opp-mid-2')],
        },
      ],
    });

    expect(data.players).toEqual([
      expect.objectContaining({ playerId: 'my-sub', slot: 'INTERCHANGE' }),
      expect.objectContaining({ playerId: 'mine', slot: 'UTIL' }),
    ]);
    expect(opponentGoals(data)).toBe(3);
  });

  it('picks the opponent a team by position when they have no earlier lineup', async () => {
    const data = await open({
      squads: {
        [VIEWER]: [squadRow('mine', 'MID')],
        [OPPONENT]: [oppFwd, oppSpare, oppMid2, oppMid],
      },
    });

    expect(opponentGoals(data)).toBe(6);
  });

  it('skips players on a bye or injured, as the lineup made at round start does', async () => {
    const data = await open({
      squads: {
        [VIEWER]: [],
        [OPPONENT]: [
          squadRow('opp-bye', 'MID'),
          squadRow('opp-injured', 'FWD'),
          oppFwd,
          oppMid,
          oppMid2,
        ],
      },
    });

    expect(opponentGoals(data)).toBe(6);
  });

  it('treats a saved lineup with nobody in it as not saved', async () => {
    const data = await open({
      squads: { [VIEWER]: [], [OPPONENT]: [oppFwd, oppMid] },
      lineups: [roundFour, lineupOf(OPPONENT, 5, [])],
    });

    expect(opponentGoals(data)).toBe(5);
  });

  it('keeps the on-field players of a lineup the opponent has saved for the round', async () => {
    const data = await open({
      squads: { [VIEWER]: [], [OPPONENT]: [oppFwd, oppMid2, oppMid] },
      lineups: [
        roundFour,
        lineupOf(OPPONENT, 5, [
          lineupRow(oppFwd, 'FWD'),
          lineupRow(oppMid2, 'MID'),
          lineupRow(oppMid, 'INTERCHANGE'),
        ]),
      ],
    });

    expect(opponentGoals(data)).toBe(3);
  });

  it('still loads the page when the opponent squad cannot be read', async () => {
    const squads = { [VIEWER]: [squadRow('mine', 'MID')], [OPPONENT]: [oppFwd, oppMid] };
    await open({ squads });
    mocks.rosterFindMany.mockImplementation(async ({ where }) => {
      if (where.memberId === OPPONENT) throw new Error('connection refused');
      return squads[VIEWER];
    });

    const response = await GET(
      new NextRequest('http://localhost/api/leagues/league-1/lineups/5'),
      params
    );

    expect(response.status).toBe(200);
    expect((await response.json()).data.matchupComparison).toBeNull();
  });

  it("answers with totals only, and leaves the viewer's own team as it was", async () => {
    const squads = {
      [VIEWER]: [squadRow('mine', 'MID'), traded],
      [OPPONENT]: [oppFwd, oppMid, oppMid2, squadRow('opp-injured', 'FWD')],
    };
    const lineups = [lineupOf(OPPONENT, 4, [lineupRow(oppMid, 'MID'), lineupRow(oppFwd, 'BENCH')])];
    const alone = await open({ squads, lineups, hasOpponent: false });
    const data = await open({ squads, lineups });

    expect(opponentGoals(data)).toBe(6);
    expect(JSON.stringify(data)).not.toContain('opp-');
    expect(data.players).toEqual(alone.players);
    expect(data.rosterPlayers).toEqual(alone.rosterPlayers);
    expect(data.departedPlayers).toEqual(alone.departedPlayers);
    expect(data.playerStats).toEqual(alone.playerStats);
  });

  it('writes nothing for the opponent', async () => {
    await open({
      squads: { [VIEWER]: [], [OPPONENT]: [oppFwd, oppMid] },
      // `loadMemberLineup` rewrites a stored BENCH row, so it is a write for a lineup like this one.
      lineups: [lineupOf(OPPONENT, 5, [lineupRow(oppMid, 'MID'), lineupRow(oppFwd, 'BENCH')])],
    });

    expect(mocks.ensureDefaultLineups).not.toHaveBeenCalled();
    expect(mocks.synchronizeLineupPlayerLocks).not.toHaveBeenCalled();
    expect(mocks.loadMemberLineup).not.toHaveBeenCalledWith(
      expect.objectContaining({ memberId: OPPONENT })
    );
  });
});

describe('round category scores before the matchup is final', () => {
  const HOME_WINS_GOALS = [
    { category: 'goals', homeValue: 9, awayValue: 4, direction: 'HIGH_WINS', winner: 'home' },
    { category: 'clangers', homeValue: 12, awayValue: 12, direction: 'LOW_WINS', winner: 'draw' },
  ];
  /** What the matchup loader fills in when it has no score for a category. */
  const FILLED_ZEROS = HOME_WINS_GOALS.map((row) => ({
    ...row,
    homeValue: 0,
    awayValue: 0,
    winner: 'draw',
  }));
  const team = (id: string) => ({
    id,
    teamName: `Team ${id}`,
    players: [{ playerId: `player-of-${id}`, name: `Player of ${id}` }],
  });
  const card = (over: Record<string, unknown> = {}) => ({
    id: 'matchup-1',
    status: 'LIVE',
    provisional: true,
    homeMember: team('member-1'),
    awayMember: team('member-2'),
    byeMember: null,
    categoryRows: HOME_WINS_GOALS,
    ...over,
  });
  const storedScore = (categoriesJson: unknown) => [{ memberId: 'member-1', categoriesJson }];

  async function openLiveRound({
    matchup = {},
    model,
  }: {
    matchup?: Record<string, unknown>;
    model: Record<string, unknown> | Error | null;
  }) {
    mocks.leagueFindUnique.mockResolvedValue({
      activeSeasonId: 'season-1',
      id: 'league-1',
      ownerId: 'owner-1',
      categoriesJson: ['goals', 'clangers'],
      settings: {
        competitionStatus: 'ACTIVE',
        competitionRulesVersion: 2,
        competitionRulesJson: null,
        categoryDirectionsJson: { clangers: 'LOW_WINS' },
        lineupSlotsJson: null,
      },
    });
    mocks.loadMemberLineupRoundContext.mockResolvedValue({
      source: 'PUBLISHED',
      round: 2,
      aflRound: 17,
      phase: 'REGULAR',
      roundStatus: 'LOCKED',
      startsAt: new Date('2026-01-01T09:00:00.000Z'),
      fallbackLockAt: null,
      lockAt: null,
      lockState: 'LOCKED',
      opponent: { id: 'member-2', teamName: 'Hard Ball Gets' },
    });
    mocks.matchupFindFirst.mockResolvedValue({
      id: 'matchup-1',
      status: 'SCHEDULED',
      homeMemberId: 'member-1',
      awayMemberId: 'member-2',
      scores: [],
      ...matchup,
    });
    if (model instanceof Error) mocks.loadLeagueMatchupReadModel.mockRejectedValue(model);
    else mocks.loadLeagueMatchupReadModel.mockResolvedValue(model);

    const response = await GET(
      new NextRequest('http://localhost/api/leagues/league-1/lineups/2'),
      params
    );
    expect(response.status).toBe(200);
    return (await response.json()).data;
  }

  const scoresOf = (data: {
    matchupComparison: {
      categories: Array<{
        key: string;
        yourValue: number | null;
        opponentValue: number | null;
        result: string;
      }>;
    } | null;
  }) =>
    data.matchupComparison?.categories.map((row) => [
      row.key,
      row.yourValue,
      row.opponentValue,
      row.result,
    ]);

  it('shows the live score while nothing is stored yet', async () => {
    const data = await openLiveRound({ model: { round: 2, matchups: [card()] } });

    expect(data.matchupComparison).toMatchObject({
      mode: 'live',
      opponentName: 'Hard Ball Gets',
    });
    expect(scoresOf(data)).toEqual([
      ['goals', 9, 4, 'won'],
      ['clangers', 12, 12, 'drawn'],
    ]);
    expect(mocks.loadLeagueMatchupReadModel).toHaveBeenCalledWith({
      leagueId: 'league-1',
      userId: 'user-1',
      round: 2,
      canManage: false,
    });
  });

  it("reads the live score from the away side when that is the viewer's", async () => {
    const data = await openLiveRound({
      matchup: { homeMemberId: 'member-2', awayMemberId: 'member-1' },
      model: {
        round: 2,
        matchups: [card({ homeMember: team('member-2'), awayMember: team('member-1') })],
      },
    });

    expect(scoresOf(data)).toEqual([
      ['goals', 4, 9, 'lost'],
      ['clangers', 12, 12, 'drawn'],
    ]);
  });

  it('prefers the live score to an older stored one', async () => {
    const data = await openLiveRound({
      matchup: { status: 'LIVE', scores: storedScore(FILLED_ZEROS) },
      model: { round: 2, matchups: [card()] },
    });

    expect(scoresOf(data)?.[0]).toEqual(['goals', 9, 4, 'won']);
  });

  it('leaves every category pending until the first AFL game starts', async () => {
    const data = await openLiveRound({
      model: {
        round: 2,
        matchups: [card({ status: 'SCHEDULED', provisional: false, categoryRows: FILLED_ZEROS })],
      },
    });

    expect(scoresOf(data)).toEqual([
      ['goals', null, null, 'pending'],
      ['clangers', null, null, 'pending'],
    ]);
  });

  it('never shows the zeros a card is filled with when it has no live score', async () => {
    const data = await openLiveRound({
      model: {
        round: 2,
        matchups: [card({ status: 'LIVE', provisional: false, categoryRows: FILLED_ZEROS })],
      },
    });

    expect(data.matchupComparison).toBeNull();
  });

  it('uses the stored score when the live one cannot be read', async () => {
    const data = await openLiveRound({
      matchup: { status: 'LIVE', scores: storedScore(HOME_WINS_GOALS) },
      model: new Error('AFL stats could not be read'),
    });

    expect(scoresOf(data)?.[0]).toEqual(['goals', 9, 4, 'won']);
  });

  it.each([
    ['another round', { round: 3, matchups: [card()] }],
    ['a bye', { round: 2, matchups: [card({ awayMember: null })] }],
    ['another opponent', { round: 2, matchups: [card({ awayMember: team('member-3') })] }],
  ])('ignores a card for %s', async (_name, model) => {
    expect((await openLiveRound({ model })).matchupComparison).toBeNull();
  });

  it('answers with category totals only, never a player line from the card', async () => {
    const data = await openLiveRound({ model: { round: 2, matchups: [card()] } });

    expect(data.matchupComparison).not.toBeNull();
    expect(JSON.stringify(data)).not.toMatch(/player-of-|Player of/);
  });

  it('waits for the other reads before it loads the live score', async () => {
    let releasePlayers!: (players: unknown[]) => void;
    mocks.getPlayers.mockReturnValue(
      new Promise((resolve) => {
        releasePlayers = resolve;
      })
    );

    const pending = openLiveRound({ model: { round: 2, matchups: [card()] } });
    await vi.waitFor(() => expect(mocks.matchupFindFirst).toHaveBeenCalledTimes(1));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(mocks.loadLeagueMatchupReadModel).not.toHaveBeenCalled();
    releasePlayers([]);
    await pending;

    expect(mocks.loadLeagueMatchupReadModel).toHaveBeenCalledTimes(1);
  });
});

describe("another team's lineup", () => {
  const view = (memberId: string) =>
    GET(
      new NextRequest(`http://localhost/api/leagues/league-1/lineups/2?memberId=${memberId}`),
      params
    );

  beforeEach(() => {
    mocks.getAuthenticatedUserId.mockResolvedValue('user-1');
    mocks.getLeagueMembershipAccess.mockResolvedValue({
      isMember: true,
      memberId: 'member-1',
      canManage: true,
    });
    mocks.resolveRequestedLineupRound.mockReturnValue(2);
    mocks.memberFindFirst.mockResolvedValue({ id: 'member-2' });
    mocks.loadMemberLineup.mockResolvedValue(null);
  });

  it('reads the squad of the team asked for, and offers nothing that manages the league', async () => {
    const response = await view('member-2');

    expect(response.status).toBe(200);
    expect((await response.json()).data.canManageCompetition).toBe(false);
    expect(mocks.rosterFindMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { leagueId: 'league-1', memberId: 'member-2' } })
    );
    expect(mocks.findPlayersLockedForMove).not.toHaveBeenCalled();
  });

  it('refuses a team that is not active in this league', async () => {
    mocks.memberFindFirst.mockResolvedValue(null);
    const response = await view('member-of-another-league');

    expect(response.status).toBe(404);
    expect(mocks.memberFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: 'member-of-another-league',
          leagueId: 'league-1',
          isActive: true,
        }),
      })
    );
    expect(mocks.rosterFindMany).not.toHaveBeenCalled();
  });

  it('writes nothing, even once the round has started with no lineup saved', async () => {
    mocks.loadMemberLineupRoundContext.mockResolvedValue({
      source: 'PUBLISHED',
      round: 2,
      aflRound: 17,
      phase: 'REGULAR',
      roundStatus: 'LOCKED',
      startsAt: new Date('2026-01-01T09:00:00.000Z'),
      fallbackLockAt: null,
      lockAt: null,
      lockState: 'LOCKED',
      opponent: null,
    });
    expect((await view('member-2')).status).toBe(200);
    mocks.loadMemberLineup.mockResolvedValue({ round: 2, players: [], autosubs: [] });
    expect((await view('member-2')).status).toBe(200);

    expect(mocks.ensureDefaultLineups).not.toHaveBeenCalled();
    expect(mocks.loadMemberLineup).toHaveBeenCalledWith(
      expect.objectContaining({ memberId: 'member-2', persist: false })
    );
    expect(mocks.synchronizeLineupPlayerLocks).toHaveBeenCalledOnce();
    expect(mocks.synchronizeLineupPlayerLocks).toHaveBeenCalledWith(
      expect.objectContaining({ persist: false })
    );
  });
});
