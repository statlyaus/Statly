import { afterEach, describe, expect, it, vi } from 'vitest';

const findManyMock = vi.fn();
const loggerErrorMock = vi.fn();
const loggerWarnMock = vi.fn();
// Every league has a rostered player unless a test lists it here.
const undraftedLeagueIds = new Set<string>();
// Leagues whose active-season draft is COMPLETED.
const draftedLeagueIds = new Set<string>();

vi.mock('@/lib/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: (...args: unknown[]) => loggerWarnMock(...args),
    error: (...args: unknown[]) => loggerErrorMock(...args),
  },
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    leagueCompetitionRound: { findMany: (...args: unknown[]) => findManyMock(...args) },
    leagueRosterPlayer: {
      findMany: async ({ where }: { where: { leagueId: { in: string[] } } }) =>
        where.leagueId.in
          .filter((leagueId) => !undraftedLeagueIds.has(leagueId))
          .map((leagueId) => ({ leagueId })),
    },
    draft: {
      findMany: async ({ where }: { where: { leagueId: { in: string[] }; status: string } }) =>
        where.status === 'COMPLETED'
          ? where.leagueId.in
              .filter((leagueId) => draftedLeagueIds.has(leagueId))
              .map((leagueId) => ({ leagueId }))
          : [],
    },
  },
}));

vi.mock('@/server/etl/etlRoundData', () => ({ getRoundMatches: vi.fn(async () => []) }));

vi.mock('@/server/leagues/matchupReadModel', () => ({
  recalculateLeagueRoundMatchups: vi.fn(),
}));

// FINAL rounds whose AFL stats were corrected after they were finalised; none unless a test sets them.
const correctedRoundsMock = vi.fn(async (): Promise<unknown[]> => []);
vi.mock('./finalRoundStatCorrections', () => ({
  findFinalRoundsWithCorrectedStats: () => correctedRoundsMock(),
}));

const { scoreStartedLeagueRounds, STALLED_ROUND_GRACE_HOURS } =
  await import('./roundScoringSchedule');
const { getCurrentRoundEtlDataCache } = await import('./roundEtlDataCache');

const HOUR = 60 * 60 * 1000;
const ROUND_START = new Date('2026-04-02T08:30:00Z');

function startedRound(leagueId: string, round: number, startsAt = ROUND_START) {
  return {
    leagueId,
    round,
    startsAt,
    season: { year: 2026 },
    fixtureVersion: 1,
    league: { settings: { competitionRulesVersion: 1 } },
  };
}

function unavailable(round: number, matchStarts: Date[], missingPlayerIds = ['player-9']) {
  return {
    round,
    status: 'SCHEDULED' as const,
    recalculated: 0,
    scores: [],
    missingPlayerIds,
    roundStatus: {
      earliestStartAt: matchStarts[0] ?? null,
      latestEndAt: null,
      anyLive: false,
      allFinal: false,
      hasUnavailableStatus: true,
      matches: matchStarts.map((startsAt, index) => ({
        matchId: `m${index}`,
        startsAt,
        status: 'final',
        statusUnavailable: false,
      })),
    },
  };
}

function scored(
  round: number,
  status: 'SCHEDULED' | 'LIVE' | 'FINAL',
  matches: Array<{ matchId: string; startsAt: Date; status: 'scheduled' | 'live' | 'final' }>
) {
  return {
    round,
    status,
    recalculated: 2,
    scores: [],
    unresolvedMatchupIds: [] as string[],
    roundStatus: {
      earliestStartAt: matches[0]?.startsAt ?? null,
      latestEndAt: null,
      anyLive: matches.some((match) => match.status === 'live'),
      allFinal: matches.length > 0 && matches.every((match) => match.status === 'final'),
      hasUnavailableStatus: false,
      matches: matches.map((match) => ({ ...match, statusUnavailable: false })),
    },
  };
}

const lastMatchStart = new Date(ROUND_START.getTime() + 72 * HOUR);

describe('scoreStartedLeagueRounds stalled rounds', () => {
  afterEach(() => {
    findManyMock.mockReset();
    loggerErrorMock.mockReset();
    loggerWarnMock.mockReset();
    undraftedLeagueIds.clear();
    draftedLeagueIds.clear();
  });

  it('scores a drafted league in which every team has dropped its whole squad', async () => {
    undraftedLeagueIds.add('league-a');
    draftedLeagueIds.add('league-a');
    findManyMock.mockResolvedValue([startedRound('league-a', 3)]);
    const recalculate = vi.fn(async () => scored(3, 'FINAL', []));

    const run = await scoreStartedLeagueRounds(lastMatchStart, recalculate as never);

    expect(run.skippedLeagues).toEqual([]);
    expect(run.leagues).toEqual([
      { leagueId: 'league-a', rounds: [{ round: 3, status: 'FINAL', recalculated: 2 }] },
    ]);
  });

  it('skips a league with no rostered players instead of reporting its rounds as stalled', async () => {
    undraftedLeagueIds.add('league-a');
    findManyMock.mockResolvedValue([
      startedRound('league-a', 3),
      startedRound('league-a', 4),
      startedRound('league-b', 3),
    ]);
    const recalculate = vi.fn(async () => unavailable(3, [ROUND_START, lastMatchStart]));
    const now = new Date(lastMatchStart.getTime() + (STALLED_ROUND_GRACE_HOURS + 1) * HOUR);

    const run = await scoreStartedLeagueRounds(now, recalculate as never);

    expect(run.skippedLeagues).toEqual([{ leagueId: 'league-a', reason: 'no-rostered-players' }]);
    expect(recalculate).toHaveBeenCalledTimes(1);
    expect(recalculate).toHaveBeenCalledWith({ leagueId: 'league-b', round: 3, finalize: false });
    expect(run.leagues.map((league) => league.leagueId)).toEqual(['league-b']);
    // A league with players whose round stalls still fails the run.
    expect(run.stalledRounds).toMatchObject([{ leagueId: 'league-b', round: 3 }]);
    expect(loggerWarnMock).toHaveBeenCalledWith(
      'Scheduled round scoring skipped a league with no rostered players',
      { leagueId: 'league-a', rounds: [3, 4] }
    );
  });

  it('reports a round still unavailable past the grace period after its last match', async () => {
    findManyMock.mockResolvedValue([startedRound('league-a', 3)]);
    const recalculate = vi.fn(async () =>
      unavailable(3, [ROUND_START, lastMatchStart], ['player-1', 'player-2'])
    );
    const now = new Date(lastMatchStart.getTime() + (STALLED_ROUND_GRACE_HOURS + 1) * HOUR);

    const run = await scoreStartedLeagueRounds(now, recalculate as never);

    expect(run.stalledRounds).toEqual([
      {
        leagueId: 'league-a',
        season: 2026,
        round: 3,
        status: 'SCHEDULED',
        stalledSince: new Date(
          lastMatchStart.getTime() + STALLED_ROUND_GRACE_HOURS * HOUR
        ).toISOString(),
        reason: 'unavailable-stats',
        missingPlayerIds: ['player-1', 'player-2'],
      },
    ]);
    expect(run.failedLeagueIds).toEqual([]);
    expect(loggerErrorMock).toHaveBeenCalledWith(
      'Round scoring stalled: league league-a, season 2026, round 3 (unavailable-stats)',
      expect.objectContaining({
        leagueId: 'league-a',
        round: 3,
        missingPlayerIds: ['player-1', 'player-2'],
      })
    );
  });

  it('does not report a round still inside the grace period after its last match', async () => {
    findManyMock.mockResolvedValue([startedRound('league-a', 3)]);
    const recalculate = vi.fn(async () => unavailable(3, [ROUND_START, lastMatchStart]));
    // Long after the round started, but the last match was only a few hours ago.
    const now = new Date(lastMatchStart.getTime() + (STALLED_ROUND_GRACE_HOURS - 1) * HOUR);

    const run = await scoreStartedLeagueRounds(now, recalculate as never);

    expect(run.stalledRounds).toEqual([]);
    expect(run.leagues[0].rounds).toEqual([{ round: 3, status: 'SCHEDULED', recalculated: 0 }]);
    expect(loggerErrorMock).not.toHaveBeenCalled();
  });

  it('falls back to the round start when no match times are known', async () => {
    findManyMock.mockResolvedValue([startedRound('league-a', 3)]);
    const recalculate = vi.fn(async () => unavailable(3, []));
    const now = new Date(ROUND_START.getTime() + (STALLED_ROUND_GRACE_HOURS + 1) * HOUR);

    const run = await scoreStartedLeagueRounds(now, recalculate as never);

    expect(run.stalledRounds).toMatchObject([{ leagueId: 'league-a', round: 3 }]);
  });

  it('reports nothing stalled for a normally scored round', async () => {
    findManyMock.mockResolvedValue([startedRound('league-a', 3)]);
    const recalculate = vi.fn(async () => ({
      round: 3,
      status: 'FINAL' as const,
      recalculated: 2,
      scores: [],
      roundStatus: { ...unavailable(3, [ROUND_START]).roundStatus, hasUnavailableStatus: false },
    }));
    const now = new Date(ROUND_START.getTime() + 30 * 24 * HOUR);

    const run = await scoreStartedLeagueRounds(now, recalculate as never);

    expect(run.stalledRounds).toEqual([]);
    expect(run.leagues[0].rounds).toEqual([{ round: 3, status: 'FINAL', recalculated: 2 }]);
  });

  it('reports a round whose AFL matches never go final past the grace period', async () => {
    findManyMock.mockResolvedValue([startedRound('league-a', 3)]);
    const recalculate = vi.fn(async () =>
      scored(3, 'LIVE', [
        { matchId: 'm1', startsAt: ROUND_START, status: 'final' },
        { matchId: 'm2', startsAt: lastMatchStart, status: 'live' },
        { matchId: 'm3', startsAt: lastMatchStart, status: 'scheduled' },
      ])
    );
    const now = new Date(lastMatchStart.getTime() + (STALLED_ROUND_GRACE_HOURS + 1) * HOUR);

    const run = await scoreStartedLeagueRounds(now, recalculate as never);

    expect(run.stalledRounds).toEqual([
      {
        leagueId: 'league-a',
        season: 2026,
        round: 3,
        status: 'LIVE',
        stalledSince: new Date(
          lastMatchStart.getTime() + STALLED_ROUND_GRACE_HOURS * HOUR
        ).toISOString(),
        reason: 'afl-matches-not-final',
        missingPlayerIds: [],
        aflMatchIdsNotFinal: ['m2', 'm3'],
      },
    ]);
    expect(loggerErrorMock).toHaveBeenCalledWith(
      'Round scoring stalled: league league-a, season 2026, round 3 (afl-matches-not-final)',
      expect.objectContaining({
        reason: 'afl-matches-not-final',
        aflMatchIdsNotFinal: ['m2', 'm3'],
      })
    );
  });

  it('reports a round held open by an unresolved matchup past the grace period', async () => {
    findManyMock.mockResolvedValue([startedRound('league-a', 3)]);
    const recalculate = vi.fn(async () => ({
      ...scored(3, 'SCHEDULED', [
        { matchId: 'm1', startsAt: ROUND_START, status: 'final' },
        { matchId: 'm2', startsAt: lastMatchStart, status: 'final' },
      ]),
      unresolvedMatchupIds: ['matchup-7'],
    }));
    const now = new Date(lastMatchStart.getTime() + (STALLED_ROUND_GRACE_HOURS + 1) * HOUR);

    const run = await scoreStartedLeagueRounds(now, recalculate as never);

    expect(run.stalledRounds).toEqual([
      expect.objectContaining({
        leagueId: 'league-a',
        round: 3,
        status: 'SCHEDULED',
        reason: 'unresolved-matchups',
        missingPlayerIds: [],
        unresolvedMatchupIds: ['matchup-7'],
      }),
    ]);
    expect(run.failedLeagueIds).toEqual([]);
  });

  it('names the game a No Losers round is waiting on for its result', async () => {
    findManyMock.mockResolvedValue([startedRound('league-a', 3)]);
    const recalculate = vi.fn(async () => ({
      ...scored(3, 'LIVE', [{ matchId: 'm1', startsAt: lastMatchStart, status: 'final' }]),
      unresolvedMatchupIds: [],
      waitingOnResults: ['Waiting on the result of Geelong v Hawthorn'],
    }));
    const now = new Date(lastMatchStart.getTime() + (STALLED_ROUND_GRACE_HOURS + 1) * HOUR);

    const run = await scoreStartedLeagueRounds(now, recalculate as never);

    expect(run.stalledRounds).toEqual([
      expect.objectContaining({
        reason: 'afl-results-missing',
        waitingOnResults: ['Waiting on the result of Geelong v Hawthorn'],
      }),
    ]);
  });

  it('does not report an unfinished round inside the grace period', async () => {
    findManyMock.mockResolvedValue([startedRound('league-a', 3)]);
    const recalculate = vi.fn(async () => ({
      ...scored(3, 'LIVE', [{ matchId: 'm2', startsAt: lastMatchStart, status: 'live' }]),
      unresolvedMatchupIds: ['matchup-7'],
    }));
    const now = new Date(lastMatchStart.getTime() + (STALLED_ROUND_GRACE_HOURS - 1) * HOUR);

    const run = await scoreStartedLeagueRounds(now, recalculate as never);

    expect(run.stalledRounds).toEqual([]);
    expect(loggerErrorMock).not.toHaveBeenCalled();
  });

  it('shares a single scoped roundDataCache across leagues in one scoring sweep', async () => {
    findManyMock.mockResolvedValue([startedRound('league-a', 3), startedRound('league-b', 3)]);
    const seenCaches: unknown[] = [];
    const recalculate = vi.fn(async () => {
      seenCaches.push(getCurrentRoundEtlDataCache());
      return scored(3, 'FINAL', [{ matchId: 'm1', startsAt: ROUND_START, status: 'final' }]);
    });

    await scoreStartedLeagueRounds(new Date(ROUND_START.getTime() + HOUR), recalculate as never);

    expect(recalculate).toHaveBeenCalledTimes(2);
    expect(seenCaches[0]).toBeInstanceOf(Map);
    expect(seenCaches[1]).toBe(seenCaches[0]);
    expect(getCurrentRoundEtlDataCache()).toBeUndefined();
  });

  it('rescores a FINAL round with corrected stats once, in round order, without blocking later rounds', async () => {
    findManyMock.mockResolvedValue([startedRound('league-a', 4)]);
    correctedRoundsMock.mockResolvedValueOnce([
      { leagueId: 'league-a', round: 3, startsAt: ROUND_START, season: 2026 },
      { leagueId: 'league-a', round: 4, startsAt: ROUND_START, season: 2026 },
    ]);
    const recalculate = vi.fn(async ({ round }: { round: number }) => {
      if (round === 3) throw new Error('UNSCORED_MATCHUP_IN_FINAL_ROUND');
      return scored(round, 'LIVE', [{ matchId: 'm1', startsAt: ROUND_START, status: 'live' }]);
    });

    const run = await scoreStartedLeagueRounds(
      new Date(ROUND_START.getTime() + HOUR),
      recalculate as never
    );

    expect(recalculate.mock.calls.map(([args]) => args)).toEqual([
      { leagueId: 'league-a', round: 3, finalize: false },
      { leagueId: 'league-a', round: 4, finalize: false },
    ]);
    expect(run.leagues[0]).toMatchObject({
      error: 'UNSCORED_MATCHUP_IN_FINAL_ROUND',
      rounds: [{ round: 4, status: 'LIVE' }],
    });
  });

  it('stands down for another run scoring the same league, without failing or claiming the round', async () => {
    findManyMock.mockResolvedValue([startedRound('league-1', 1), startedRound('league-1', 2)]);
    const recalculate = vi.fn().mockResolvedValue({
      round: 1,
      status: 'LIVE',
      recalculated: 0,
      scores: [],
      blocked: 'OVERTAKEN_BY_ANOTHER_RUN',
      roundStatus: { matches: [] },
    });
    loggerErrorMock.mockClear();

    const run = await scoreStartedLeagueRounds(ROUND_START, recalculate);

    expect(run.failedLeagueIds).toEqual([]);
    expect(run.stalledRounds).toEqual([]);
    expect(run.leagues).toEqual([{ leagueId: 'league-1', rounds: [], stoodDownRound: 1 }]);
    expect(recalculate).toHaveBeenCalledTimes(1);
    expect(loggerErrorMock).not.toHaveBeenCalled();
  });
});
