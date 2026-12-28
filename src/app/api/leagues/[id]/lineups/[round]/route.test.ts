import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getAuthenticatedUserId: vi.fn(),
  getLeagueMembershipAccess: vi.fn(),
  leagueFindUnique: vi.fn(),
  rosterFindMany: vi.fn(),
  lineupFindFirst: vi.fn(),
  createSetupLineupRoundContext: vi.fn(),
  loadMemberLineup: vi.fn(),
  loadMemberLineupRoundContext: vi.fn(),
  loadRoundPlayerGameStarts: vi.fn(),
  loadRoundPlayerFixtures: vi.fn(),
  standingFindMany: vi.fn(),
  memberFindMany: vi.fn(),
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
}));

vi.mock('@/server/players/playerPoolReadModel', () => ({
  listLatestSeasonStatPlayers: mocks.getPlayers,
}));
vi.mock('@/lib/logger', () => ({ logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() } }));
vi.mock('@/server/leagues/defaultLineups', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/server/leagues/defaultLineups')>()),
  ensureDefaultLineups: mocks.ensureDefaultLineups,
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
    leagueLineup: { findFirst: mocks.lineupFindFirst },
    leagueStanding: { findMany: mocks.standingFindMany },
    leagueMember: { findMany: mocks.memberFindMany },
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
  mocks.lineupFindFirst.mockResolvedValue(null);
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
  it('resolves "next" to the next editable round', async () => {
    mocks.resolveNextEditableRoundNumber.mockResolvedValue(5);
    mocks.resolveRequestedLineupRound.mockReturnValue(5);

    await GET(new NextRequest('http://localhost/api/leagues/league-1/lineups/next'), {
      params: Promise.resolve({ id: 'league-1', round: 'next' }),
    });

    expect(mocks.resolveNextEditableRoundNumber).toHaveBeenCalledWith('league-1');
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
    mocks.loadMemberLineup.mockImplementation(async ({ memberId }: { memberId: string }) =>
      memberId === 'member-2'
        ? {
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
          }
        : null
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

  it('returns stored round category totals oriented to the viewer when LIVE or LOCKED', async () => {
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
  });

  it('fails closed to null when opponent has no starters (OPEN) or no stored scores (LIVE)', async () => {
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
