import { NextRequest } from 'next/server';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const findManyMock = vi.fn();
const recalculateMock = vi.fn();
const rescoreCorrectionsMock = vi.fn();
const loggerErrorMock = vi.fn();
const loggerInfoMock = vi.fn();

vi.mock('@/lib/logger', () => ({
  logger: {
    info: (...args: unknown[]) => loggerInfoMock(...args),
    warn: vi.fn(),
    error: (...args: unknown[]) => loggerErrorMock(...args),
  },
}));

// Every league has a rostered player unless a test lists it here.
const undraftedLeagueIds = new Set<string>();

vi.mock('@/lib/prisma', () => ({
  prisma: {
    leagueCompetitionRound: { findMany: (...args: unknown[]) => findManyMock(...args) },
    leagueRosterPlayer: {
      findMany: async ({ where }: { where: { leagueId: { in: string[] } } }) =>
        where.leagueId.in
          .filter((leagueId) => !undraftedLeagueIds.has(leagueId))
          .map((leagueId) => ({ leagueId })),
    },
    // None of the leagues without a player has finished its draft.
    draft: { findMany: async () => [] },
  },
}));

vi.mock('@/server/leagues/matchupReadModel', () => ({
  recalculateLeagueRoundMatchups: (...args: unknown[]) => recalculateMock(...args),
}));

// Stat corrections on FINAL rounds have their own tests (finalRoundStatCorrection); none here.
vi.mock('@/server/leagues/finalRoundStatCorrections', () => ({
  findFinalRoundsWithCorrectedStats: async () => [],
}));

vi.mock('@/server/leagues/noLosersResultCorrections', () => ({
  rescoreCorrectedResultRounds: (...args: unknown[]) => rescoreCorrectionsMock(...args),
}));

const { GET, POST } = await import('./route');

const URL_BASE = 'http://localhost/api/cron/scoring';
const authorized = () =>
  new NextRequest(URL_BASE, { headers: { authorization: 'Bearer cron-secret' } });

function startedRound(leagueId: string, round: number, fixtureVersion = 1, published = 1) {
  return {
    leagueId,
    round,
    startsAt: new Date(),
    fixtureVersion,
    league: { settings: { competitionRulesVersion: published } },
  };
}

function recalculated(round: number, status: 'LIVE' | 'FINAL' = 'LIVE') {
  return {
    round,
    status,
    recalculated: 2,
    scores: [],
    unresolvedMatchupIds: [],
    roundStatus: { hasUnavailableStatus: false, allFinal: status === 'FINAL', matches: [] },
  };
}

describe('/api/cron/scoring', () => {
  beforeEach(() => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('CRON_SECRET', 'cron-secret');
    findManyMock.mockResolvedValue([]);
    rescoreCorrectionsMock.mockResolvedValue({ rounds: [], pending: [], failedLeagueIds: [] });
    recalculateMock.mockImplementation(async ({ round }: { round: number }) => recalculated(round));
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    findManyMock.mockReset();
    recalculateMock.mockReset();
    rescoreCorrectionsMock.mockReset();
    loggerErrorMock.mockReset();
    undraftedLeagueIds.clear();
  });

  it('answers 200 and lists a published league that never drafted as skipped', async () => {
    undraftedLeagueIds.add('league-undrafted');
    findManyMock.mockResolvedValue([
      startedRound('league-undrafted', 1),
      startedRound('league-a', 1),
    ]);

    const response = await GET(authorized());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({
      ok: true,
      skippedLeagues: [{ leagueId: 'league-undrafted', reason: 'no-rostered-players' }],
      failedLeagueIds: [],
      stalledRounds: [],
    });
    expect(recalculateMock).toHaveBeenCalledTimes(1);
    expect(recalculateMock).toHaveBeenCalledWith({
      leagueId: 'league-a',
      round: 1,
      finalize: false,
    });
  });

  it('re-scores rounds scored on a corrected AFL result and reports them (#1295)', async () => {
    const corrected = {
      leagueId: 'league-nl',
      round: 3,
      status: 'FINAL',
      recalculated: 1,
      correctedResultIds: ['result-old'],
    };
    rescoreCorrectionsMock.mockResolvedValue({
      rounds: [corrected],
      pending: [],
      failedLeagueIds: [],
    });

    const response = await GET(authorized());

    expect(response.status).toBe(200);
    expect(rescoreCorrectionsMock).toHaveBeenCalledTimes(1);
    await expect(response.json()).resolves.toMatchObject({
      ok: true,
      resultCorrections: { rounds: [corrected], pending: [], failedLeagueIds: [] },
    });
  });

  it('reports a correction round that could not be re-scored yet as pending, not re-scored (#1315)', async () => {
    const pending = {
      leagueId: 'league-nl',
      round: 3,
      correctedResultIds: ['result-old'],
      correctedAt: '2026-07-01T00:00:00.000Z',
      overdue: false,
    };
    rescoreCorrectionsMock.mockResolvedValue({
      rounds: [],
      pending: [pending],
      failedLeagueIds: [],
    });

    const response = await GET(authorized());

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      ok: true,
      resultCorrections: { rounds: [], pending: [pending] },
    });
    expect(loggerInfoMock).toHaveBeenCalledWith(
      'Scheduled round scoring ran',
      expect.objectContaining({ resultCorrectionRounds: 0, resultCorrectionPendingRounds: 1 })
    );
  });

  it('fails the run and names the round once a correction has waited past its grace period', async () => {
    const overdue = {
      leagueId: 'league-nl',
      round: 3,
      correctedResultIds: ['result-old'],
      correctedAt: '2026-07-01T00:00:00.000Z',
      overdue: true,
    };
    rescoreCorrectionsMock.mockResolvedValue({
      rounds: [],
      pending: [overdue],
      failedLeagueIds: [],
    });

    const response = await GET(authorized());

    expect(response.status).toBe(500);
    expect(loggerErrorMock).toHaveBeenCalledWith(
      'Scheduled round scoring failed',
      expect.objectContaining({
        overdueResultCorrections: [
          { leagueId: 'league-nl', round: 3, correctedAt: overdue.correctedAt },
        ],
      })
    );
  });

  it('fails the run when a result-correction re-score fails', async () => {
    rescoreCorrectionsMock.mockResolvedValue({
      rounds: [],
      pending: [],
      failedLeagueIds: ['league-nl'],
    });

    const response = await GET(authorized());

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toMatchObject({
      ok: false,
      resultCorrections: { failedLeagueIds: ['league-nl'] },
    });
  });

  it('rejects every request when CRON_SECRET is unset outside development', async () => {
    vi.stubEnv('CRON_SECRET', '');

    const response = await GET(
      new NextRequest(URL_BASE, { headers: { authorization: 'Bearer anything' } })
    );

    expect(response.status).toBe(401);
    expect(findManyMock).not.toHaveBeenCalled();
    expect(recalculateMock).not.toHaveBeenCalled();
  });

  it.each(['GET', 'POST'] as const)('rejects a wrong secret on %s', async (method) => {
    const handler = method === 'GET' ? GET : POST;

    const response = await handler(
      new NextRequest(URL_BASE, { method, headers: { authorization: 'Bearer wrong-secret' } })
    );

    expect(response.status).toBe(401);
    expect(findManyMock).not.toHaveBeenCalled();
    expect(recalculateMock).not.toHaveBeenCalled();
  });

  it('looks only at started rounds that are not final, or are final with a demoted matchup, in published competitions', async () => {
    const response = await GET(authorized());

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    await expect(response.json()).resolves.toMatchObject({ ok: true, leagues: [] });
    // The first read looks for rounds still waiting for a start time; the last one picks the rounds to score.
    const [query] = findManyMock.mock.calls.at(-1) as [
      { where: { OR: unknown[]; startsAt: { lte: Date }; league: unknown } },
    ];
    expect(query.where.OR).toEqual([
      { status: { notIn: ['FINAL', 'NO_MATCHUP'] } },
      // A FINAL round holding a scored matchup that a re-score sent back from FINAL (#1343).
      {
        status: 'FINAL',
        matchups: {
          some: {
            status: { not: 'FINAL' },
            homeMemberId: { not: null },
            awayMemberId: { not: null },
            scores: { some: {} },
          },
        },
      },
    ]);
    expect(query.where.startsAt.lte).toBeInstanceOf(Date);
    expect(query.where.league).toEqual({
      settings: { competitionRulesVersion: { gt: 0 }, competitionStatus: { not: 'SETUP' } },
    });
  });

  it('recalculates each started round in order without forcing finalization', async () => {
    findManyMock.mockResolvedValue([
      startedRound('league-a', 1),
      startedRound('league-a', 2),
      startedRound('league-b', 1, 3, 3),
    ]);
    recalculateMock.mockImplementation(async ({ round }: { round: number }) =>
      recalculated(round, round === 1 ? 'FINAL' : 'LIVE')
    );

    const response = await GET(authorized());

    expect(response.status).toBe(200);
    expect(recalculateMock.mock.calls.map(([call]) => call)).toEqual([
      { leagueId: 'league-a', round: 1, finalize: false },
      { leagueId: 'league-a', round: 2, finalize: false },
      { leagueId: 'league-b', round: 1, finalize: false },
    ]);
    await expect(response.json()).resolves.toMatchObject({
      ok: true,
      failedLeagueIds: [],
      leagues: [
        {
          leagueId: 'league-a',
          rounds: [
            { round: 1, status: 'FINAL', recalculated: 2 },
            { round: 2, status: 'LIVE', recalculated: 2 },
          ],
        },
        { leagueId: 'league-b', rounds: [{ round: 1, status: 'FINAL', recalculated: 2 }] },
      ],
    });
  });

  it('skips rounds left over from an earlier fixture version', async () => {
    findManyMock.mockResolvedValue([startedRound('league-a', 1, 1, 2)]);

    const response = await GET(authorized());

    expect(response.status).toBe(200);
    expect(recalculateMock).not.toHaveBeenCalled();
  });

  it('keeps scoring other leagues when one fails, then reports the failure', async () => {
    findManyMock.mockResolvedValue([
      startedRound('league-a', 1),
      startedRound('league-a', 2),
      startedRound('league-b', 1),
    ]);
    recalculateMock.mockImplementation(async ({ leagueId, round }) => {
      if (leagueId === 'league-a') throw new Error('stats unavailable');
      return recalculated(round);
    });

    const response = await GET(authorized());

    expect(response.status).toBe(500);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    // League A stops at its failed round; league B is still scored.
    expect(recalculateMock.mock.calls.map(([call]) => call)).toEqual([
      { leagueId: 'league-a', round: 1, finalize: false },
      { leagueId: 'league-b', round: 1, finalize: false },
    ]);
    await expect(response.json()).resolves.toMatchObject({
      ok: false,
      failedLeagueIds: ['league-a'],
      leagues: [
        { leagueId: 'league-a', rounds: [], error: 'stats unavailable' },
        { leagueId: 'league-b', rounds: [{ round: 1, status: 'LIVE' }] },
      ],
    });
    expect(loggerErrorMock).toHaveBeenCalledWith(
      'Scheduled round scoring failed for a league',
      expect.objectContaining({ leagueId: 'league-a', round: 1, error: 'stats unavailable' })
    );
    expect(loggerErrorMock).toHaveBeenCalledWith(
      'Scheduled round scoring failed',
      expect.objectContaining({ failedLeagueIds: ['league-a'] })
    );
  });

  it('reports a round the scoring service refuses as a league failure', async () => {
    findManyMock.mockResolvedValue([startedRound('league-a', 4), startedRound('league-a', 5)]);
    recalculateMock.mockResolvedValue({
      round: 4,
      status: 'FINAL',
      recalculated: 0,
      scores: [],
      blocked: 'UNSCORED_MATCHUP_IN_FINAL_ROUND',
      unscoredMatchupIds: ['matchup-1'],
      roundStatus: {},
    });

    const response = await GET(authorized());

    expect(response.status).toBe(500);
    expect(recalculateMock).toHaveBeenCalledTimes(1);
    await expect(response.json()).resolves.toMatchObject({
      ok: false,
      failedLeagueIds: ['league-a'],
      leagues: [{ leagueId: 'league-a', error: 'UNSCORED_MATCHUP_IN_FINAL_ROUND' }],
    });
  });

  it('reports a round stalled on missing stats as a failed run', async () => {
    findManyMock.mockResolvedValue([
      { ...startedRound('league-a', 2), startsAt: new Date('2020-04-02T08:30:00Z') },
      startedRound('league-b', 1),
    ]);
    recalculateMock.mockImplementation(async ({ leagueId, round }) =>
      leagueId === 'league-a'
        ? {
            round,
            status: 'SCHEDULED',
            recalculated: 0,
            scores: [],
            missingPlayerIds: ['player-9'],
            roundStatus: { hasUnavailableStatus: true, matches: [] },
          }
        : recalculated(round)
    );

    const response = await GET(authorized());

    expect(response.status).toBe(500);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    await expect(response.json()).resolves.toMatchObject({
      ok: false,
      failedLeagueIds: [],
      stalledRounds: [
        {
          leagueId: 'league-a',
          round: 2,
          status: 'SCHEDULED',
          reason: 'unavailable-stats',
          missingPlayerIds: ['player-9'],
        },
      ],
      leagues: [
        { leagueId: 'league-a', rounds: [{ round: 2, status: 'SCHEDULED', recalculated: 0 }] },
        { leagueId: 'league-b', rounds: [{ round: 1, status: 'LIVE' }] },
      ],
    });
    expect(loggerErrorMock).toHaveBeenCalledWith(
      'Scheduled round scoring failed',
      expect.objectContaining({
        stalledRounds: [expect.objectContaining({ leagueId: 'league-a' })],
      })
    );
  });

  it('returns 500 when the started rounds cannot be read', async () => {
    findManyMock.mockRejectedValue(new Error('database down'));

    const response = await GET(authorized());

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toMatchObject({ ok: false });
    expect(recalculateMock).not.toHaveBeenCalled();
    expect(loggerErrorMock).toHaveBeenCalled();
  });
});
