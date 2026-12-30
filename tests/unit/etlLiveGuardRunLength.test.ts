import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const HOUR = 60 * 60 * 1000;
const START = new Date('2026-05-22T08:00:00.000Z'); // Friday 18:00 in Melbourne, the last run
const NOON = new Date('2026-05-23T02:00:00.000Z'); // Saturday 12:00 in Melbourne

const { store, end, pipelines } = vi.hoisted(() => ({
  store: {
    readLiveWindowMatches: vi.fn(),
    hasGameStartingBetween: vi.fn(),
    readStatsMatches: vi.fn(),
  },
  end: vi.fn(),
  pipelines: { stats: vi.fn(), fixture: vi.fn(), results: vi.fn() },
}));

vi.mock('dotenv/config', () => ({}));
vi.mock('pg', () => ({
  Pool: class {
    end = end;
  },
}));
vi.mock('../../etl/fixtureStore', () => ({ pgFixtureStore: () => store }));
vi.mock('../../etl/fetchPipeline', () => ({
  runFetchPipeline: pipelines.stats,
  runFixturePipeline: pipelines.fixture,
  runResultPipeline: pipelines.results,
}));

/** Runs the guard on a fake clock and returns how many hours it ran, or null if it was still going. */
async function hoursUntilStopped(start = START, limitHours = 14): Promise<number | null> {
  vi.resetModules();
  const { runGuardLoop } = await import('../../etl/liveGuard');
  let stoppedAt: number | null = null;
  let failure: unknown;
  const stopped = () => {
    stoppedAt = Date.now();
  };
  void runGuardLoop().then(stopped, (error) => {
    failure = error;
    stopped();
  });
  while (stoppedAt === null && Date.now() < start.getTime() + limitHours * HOUR) {
    await vi.advanceTimersByTimeAsync(60_000);
  }
  if (failure) throw failure;
  return stoppedAt === null ? null : (stoppedAt - start.getTime()) / HOUR;
}

const hoursIn = () => (Date.now() - START.getTime()) / HOUR;
/** The store's fixture lists one game, at this many hours into a run from START. */
const gameStartsAt = (hours: number) => {
  const startsAt = START.getTime() + hours * HOUR;
  store.hasGameStartingBetween.mockImplementation(
    async (from: string, to: string) => startsAt >= Date.parse(from) && startsAt <= Date.parse(to)
  );
};
const statsMatch = (matchUid: string, overrides = {}) => ({
  matchUid,
  roundNumber: 11,
  homeTeam: 'Geelong',
  awayTeam: 'Hawthorn',
  startsAt: new Date(START.getTime() - 3 * HOUR),
  status: 'final',
  hasStats: false,
  ...overrides,
});
const requested = () =>
  pipelines.stats.mock.calls.map(([options]) =>
    options.matches.map((match: { matchUid: string }) => match.matchUid)
  );
const finishedGame = { status: 'final', start_time_utc: '2026-05-22T10:30:00.000Z' }; // 20:30

describe('live guard run length', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(START);
    vi.stubEnv('DATABASE_URL', 'postgresql://unused.invalid/none');
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    store.readLiveWindowMatches.mockReset().mockResolvedValue([]);
    store.hasGameStartingBetween.mockReset().mockResolvedValue(false);
    store.readStatsMatches.mockReset().mockResolvedValue([]);
    end.mockReset().mockResolvedValue(undefined);
    for (const pipeline of Object.values(pipelines)) {
      pipeline.mockReset().mockResolvedValue(undefined);
    }
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('stops after one fixture refresh and results sweep when no game starts in its 6 hours', async () => {
    gameStartsAt(-24); // Yesterday's game keeps the results sweep due.
    expect(await hoursUntilStopped()).toBeLessThan(0.1);
    expect(pipelines.fixture).toHaveBeenCalledTimes(1);
    expect(pipelines.results).toHaveBeenCalledTimes(1);
    expect(pipelines.stats).not.toHaveBeenCalled();
  });

  it('leaves a game that starts after its 6 hours to the next run', async () => {
    gameStartsAt(6.5);
    expect(await hoursUntilStopped()).toBeLessThan(0.1);
  });

  it('waits for a later game, through the minutes before a refresh marks it in progress', async () => {
    gameStartsAt(2.5);
    // The game reads as scheduled until the first fixture refresh after its bounce.
    let refreshedAt = 0;
    pipelines.fixture.mockImplementation(async () => {
      refreshedAt = hoursIn();
    });
    store.readLiveWindowMatches.mockImplementation(async () =>
      refreshedAt >= 2.5 ? [finishedGame] : []
    );
    expect(await hoursUntilStopped()).toBeGreaterThanOrEqual(8.5);
  });

  it('keeps running for a retry when the results sweep fails', async () => {
    gameStartsAt(-24);
    pipelines.results.mockRejectedValue(new Error('Footywire is down'));
    expect(await hoursUntilStopped()).toBeGreaterThanOrEqual(6);
  });

  it('stays past 6 hours until a night game can no longer post stats', async () => {
    gameStartsAt(2.5);
    store.readLiveWindowMatches.mockImplementation(async () =>
      hoursIn() >= 2.5 ? [finishedGame] : []
    );
    // 20:30 start plus the 6-hour stats window is 02:30, 8.5 hours into the run.
    const hours = await hoursUntilStopped();
    expect(hours).toBeGreaterThanOrEqual(8.5);
    expect(hours).toBeLessThan(8.6);
  });

  it('sweeps the season results before it stops, once the last window has closed', async () => {
    store.hasGameStartingBetween.mockResolvedValue(true);
    store.readLiveWindowMatches.mockImplementation(async () =>
      hoursIn() < 7 ? [{ status: 'in_progress', start_time_utc: START.toISOString() }] : []
    );
    expect(await hoursUntilStopped()).toBeLessThan(7.1);
    expect(pipelines.results.mock.lastCall?.[0]).not.toHaveProperty('lastMatches');
  });

  it('sweeps at the start and again before it stops when a night game follows a quiet start', async () => {
    store.hasGameStartingBetween.mockResolvedValue(true);
    store.readLiveWindowMatches.mockImplementation(async () =>
      hoursIn() >= 2.5 ? [finishedGame] : []
    );
    expect(await hoursUntilStopped()).toBeLessThan(8.6);
    const sweeps = pipelines.results.mock.calls.filter(([options]) => !('lastMatches' in options));
    expect(sweeps).toHaveLength(2);
  });

  it('hands a live game over to the evening run instead of staying after noon', async () => {
    vi.setSystemTime(NOON);
    store.readLiveWindowMatches.mockResolvedValue([
      { status: 'in_progress', start_time_utc: NOON.toISOString() },
    ]);
    const hours = await hoursUntilStopped(NOON);
    expect(hours).toBeGreaterThanOrEqual(6);
    expect(hours).toBeLessThan(6.1);
  });

  it('does not take a failed window check as a sign that no game needs it', async () => {
    store.readLiveWindowMatches.mockImplementation(async () => {
      if (hoursIn() >= 5.9 && hoursIn() < 7) throw new Error('connection reset');
      return hoursIn() < 8 ? [{ status: 'in_progress', start_time_utc: START.toISOString() }] : [];
    });
    expect(await hoursUntilStopped()).toBeGreaterThanOrEqual(8);
  });

  it('stops at 11 hours whatever is still open', async () => {
    store.readLiveWindowMatches.mockResolvedValue([
      { status: 'in_progress', start_time_utc: START.toISOString() },
    ]);
    const hours = await hoursUntilStopped();
    expect(hours).toBeGreaterThanOrEqual(11);
    expect(hours).toBeLessThan(11.1);
  });

  it('fetches a finished match once, and nothing while every match has its stats', async () => {
    store.readLiveWindowMatches.mockImplementation(async () =>
      hoursIn() < 5 ? [{ status: 'in_progress', start_time_utc: START.toISOString() }] : []
    );
    let stored = false;
    pipelines.stats.mockImplementation(async () => {
      stored = true;
    });
    store.readStatsMatches.mockImplementation(async () =>
      hoursIn() < 1 ? [] : [statsMatch('2026-R11-GEE-HAW', { hasStats: stored })]
    );
    await hoursUntilStopped();
    expect(pipelines.stats.mock.calls).toEqual([
      [
        {
          season: 2026,
          matches: [{ matchUid: '2026-R11-GEE-HAW', round: 11, home: 'Geelong', away: 'Hawthorn' }],
        },
      ],
    ]);
  });

  it('retries a failed match alone, stores the others, and reports the run as failed', async () => {
    const stored = new Set<string>();
    store.readStatsMatches.mockImplementation(async () =>
      ['good', 'broken'].filter((uid) => !stored.has(uid)).map((uid) => statsMatch(uid))
    );
    pipelines.stats.mockImplementation(async ({ matches }) => {
      if (matches.some((match: { matchUid: string }) => match.matchUid === 'broken')) {
        throw new Error('HTTP error 500');
      }
      for (const match of matches) stored.add(match.matchUid);
    });
    await expect(hoursUntilStopped()).rejects.toThrow('could not be stored for broken');
    expect(hoursIn()).toBeGreaterThanOrEqual(6); // It kept trying, every 10 minutes at most.
    expect(requested().slice(0, 3)).toEqual([['good', 'broken'], ['good'], ['broken']]);
    expect(requested().length).toBeLessThan(40);
  });

  it('re-reads stored matches once in the evening run, and not in the noon run', async () => {
    const yesterday = statsMatch('stored', {
      hasStats: true,
      startsAt: new Date(START.getTime() - 24 * HOUR),
    });
    store.readStatsMatches.mockResolvedValue([yesterday]);
    expect(await hoursUntilStopped()).toBeLessThan(0.1);
    expect(requested()).toEqual([['stored']]);

    vi.setSystemTime(NOON);
    pipelines.stats.mockClear();
    await hoursUntilStopped(NOON);
    expect(pipelines.stats).not.toHaveBeenCalled();
  });

  it.each([
    ['the fixture', () => pipelines.fixture.mockRejectedValue(new Error('Footywire is down'))],
    ['PostgreSQL', () => store.readLiveWindowMatches.mockRejectedValue(new Error('refused'))],
    ['the stats', () => store.readStatsMatches.mockRejectedValue(new Error('refused'))],
  ])('fails, at its time limit, when it could never read %s', async (_source, breakIt) => {
    breakIt();
    await expect(hoursUntilStopped()).rejects.toThrow('without one successful');
    expect(hoursIn()).toBeGreaterThanOrEqual(11);
    expect(hoursIn()).toBeLessThan(11.1);
  });
});
