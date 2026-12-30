import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const HOUR = 60 * 60 * 1000;
const START = new Date('2026-05-22T08:00:00.000Z'); // Friday 18:00 in Melbourne, the last run
const NOON = new Date('2026-05-23T02:00:00.000Z'); // Saturday 12:00 in Melbourne
const MONDAY = new Date('2026-05-25T08:00:00.000Z'); // Monday 18:00, a season-sweep run
const THURSDAY = new Date('2026-05-28T08:00:00.000Z'); // Thursday 18:00, the other one

const { store, end, pipelines } = vi.hoisted(() => ({
  store: {
    readLiveWindowMatches: vi.fn(),
    hasGameStartingBetween: vi.fn(),
    readStatsMatches: vi.fn(),
    readResultMatches: vi.fn(),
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

const hoursIn = (start = START) => (Date.now() - start.getTime()) / HOUR;
/** The store's fixture lists one game, at this many hours into a run from `start`. */
const gameStartsAt = (hours: number, start = START) => {
  const startsAt = start.getTime() + hours * HOUR;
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
  stored: false,
  ...overrides,
});
const requestedOf = (pipeline: typeof pipelines.stats) =>
  pipeline.mock.calls
    .filter(([options]) => options.matches)
    .map(([options]) => options.matches.map((match: { matchUid: string }) => match.matchUid));
const requested = () => requestedOf(pipelines.stats);
const seasonSweeps = () => pipelines.results.mock.calls.filter(([options]) => !options.matches);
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
    store.readResultMatches.mockReset().mockResolvedValue([]);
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

  it('stops after one fixture refresh when no game starts in its 6 hours', async () => {
    gameStartsAt(-24);
    expect(await hoursUntilStopped()).toBeLessThan(0.1);
    expect(pipelines.fixture).toHaveBeenCalledTimes(1);
    expect(pipelines.results).not.toHaveBeenCalled(); // Friday, and yesterday's result is stored.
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

  it('refreshes the fixture often only around a start and while a result is awaited', async () => {
    const startsIn = 3; // 21:00, posted 3 hours 15 minutes later.
    const startTime = new Date(START.getTime() + startsIn * HOUR).toISOString();
    gameStartsAt(startsIn);
    const refreshes: number[] = [];
    let status = 'scheduled';
    pipelines.fixture.mockImplementation(async () => {
      const sinceStart = hoursIn() - startsIn;
      status = sinceStart >= 3.25 ? 'final' : sinceStart >= 0 ? 'in_progress' : 'scheduled';
      refreshes.push(sinceStart);
    });
    store.readLiveWindowMatches.mockImplementation(async (since: string, until: string) =>
      status === 'in_progress' || (startTime >= since && startTime <= until)
        ? [{ status, start_time_utc: startTime }]
        : []
    );
    await hoursUntilStopped();

    const between = (from: number, to: number) =>
      refreshes.filter((hour) => hour >= from && hour < to);
    expect(between(-3, -0.25)).toHaveLength(3); // Hourly.
    expect(between(-0.25, 0).length).toBeGreaterThanOrEqual(1); // Fresh when tips lock.
    expect(between(0, 0.3)).toHaveLength(1); // Marks the game in progress.
    expect(between(0.3, 2).length).toBeLessThanOrEqual(2);
    expect(between(3.25, 3.55)).toHaveLength(1); // Finds the posted result.
    expect(between(3.55, 6).length).toBeLessThanOrEqual(3);
    expect(refreshes.length).toBeLessThan(18); // 36 at one every 15 minutes.
  });

  it('sweeps the season on Monday and Thursday evenings only, once a run', async () => {
    store.hasGameStartingBetween.mockImplementation(
      async (_from: string, to: string) => Date.parse(to) <= Date.now() // Played, none to come.
    );
    const sweepsOn = async (start: Date) => {
      vi.setSystemTime(start);
      pipelines.results.mockClear();
      expect(await hoursUntilStopped(start)).toBeLessThan(0.1);
      return seasonSweeps().length;
    };
    expect(await sweepsOn(START)).toBe(0);
    expect(await sweepsOn(MONDAY)).toBe(1);
    expect(await sweepsOn(new Date(MONDAY.getTime() - 6 * HOUR))).toBe(0);
    expect(await sweepsOn(THURSDAY)).toBe(1);
  });

  it('skips the season sweep when no game started in the last 7 days', async () => {
    vi.setSystemTime(MONDAY);
    gameStartsAt(-8 * 24, MONDAY);
    expect(await hoursUntilStopped(MONDAY)).toBeLessThan(0.1);
    expect(pipelines.results).not.toHaveBeenCalled();
  });

  it('tries a failed season sweep again after 3 hours, then stops', async () => {
    vi.setSystemTime(MONDAY);
    gameStartsAt(-24, MONDAY);
    pipelines.results.mockRejectedValueOnce(new Error('Footywire is down'));
    const hours = await hoursUntilStopped(MONDAY);
    expect(hours).toBeGreaterThanOrEqual(3);
    expect(hours).toBeLessThan(3.1);
    expect(seasonSweeps()).toHaveLength(2);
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

  it('leaves the season sweep until the live window has closed', async () => {
    vi.setSystemTime(MONDAY);
    store.hasGameStartingBetween.mockResolvedValue(true);
    store.readLiveWindowMatches.mockImplementation(async () =>
      hoursIn(MONDAY) < 7 ? [{ status: 'in_progress', start_time_utc: MONDAY.toISOString() }] : []
    );
    let sweptAt = 0;
    pipelines.results.mockImplementation(async () => {
      sweptAt = hoursIn(MONDAY);
    });
    expect(await hoursUntilStopped(MONDAY)).toBeLessThan(7.1);
    expect(seasonSweeps()).toHaveLength(1);
    expect(sweptAt).toBeGreaterThanOrEqual(7);
  });

  it('fetches a missing result once in a live window, and never the ones already stored', async () => {
    store.readLiveWindowMatches.mockImplementation(async () =>
      hoursIn() < 5 ? [{ status: 'in_progress', start_time_utc: START.toISOString() }] : []
    );
    let postedAt = Infinity;
    let storedAt = 0;
    pipelines.results.mockImplementation(async () => {
      if (hoursIn() >= postedAt) storedAt = hoursIn();
    });
    postedAt = 2;
    // Another game was posted first, so this one reads as final before its own result is up.
    store.readResultMatches.mockImplementation(async () =>
      hoursIn() < 1.9 ? [] : [statsMatch('2026-R11-GEE-HAW', { stored: storedAt > 0 })]
    );
    await hoursUntilStopped();
    expect(requestedOf(pipelines.results)).toEqual([['2026-R11-GEE-HAW'], ['2026-R11-GEE-HAW']]);
    expect(pipelines.results.mock.calls[0][0]).toEqual({
      season: 2026,
      matches: [{ matchUid: '2026-R11-GEE-HAW', round: 11, home: 'Geelong', away: 'Hawthorn' }],
    });
    expect(storedAt - postedAt).toBeLessThan(0.25);
  });

  it('keeps retrying a failed result whose stats are stored, and reports the run as failed', async () => {
    const match = statsMatch('2026-R11-GEE-HAW');
    let stats = false;
    pipelines.stats.mockImplementation(async () => {
      stats = true;
    });
    pipelines.results.mockRejectedValue(new Error('HTTP error 500'));
    store.readStatsMatches.mockImplementation(async () => [{ ...match, stored: stats }]);
    store.readResultMatches.mockResolvedValue([match]);
    await expect(hoursUntilStopped()).rejects.toThrow(
      'AFL results could not be stored for 2026-R11-GEE-HAW'
    );
    expect(pipelines.stats).toHaveBeenCalledTimes(1);
    expect(pipelines.results.mock.calls.length).toBeGreaterThan(30); // Every 10 minutes for 6 hours.
    expect(pipelines.results.mock.calls.length).toBeLessThan(40);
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
      hoursIn() < 1 ? [] : [statsMatch('2026-R11-GEE-HAW', { stored: stored })]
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
      stored: true,
      startsAt: new Date(START.getTime() - 24 * HOUR),
    });
    store.readStatsMatches.mockResolvedValue([yesterday]);
    store.readResultMatches.mockResolvedValue([yesterday]);
    expect(await hoursUntilStopped()).toBeLessThan(0.1);
    expect(requested()).toEqual([['stored']]);
    expect(requestedOf(pipelines.results)).toEqual([['stored']]);

    vi.setSystemTime(NOON);
    pipelines.stats.mockClear();
    pipelines.results.mockClear();
    await hoursUntilStopped(NOON);
    expect(pipelines.stats).not.toHaveBeenCalled();
    expect(pipelines.results).not.toHaveBeenCalled();
  });

  it.each([
    ['the fixture', () => pipelines.fixture.mockRejectedValue(new Error('Footywire is down'))],
    ['PostgreSQL', () => store.readLiveWindowMatches.mockRejectedValue(new Error('refused'))],
    ['the stats', () => store.readStatsMatches.mockRejectedValue(new Error('refused'))],
    ['the results', () => store.readResultMatches.mockRejectedValue(new Error('refused'))],
  ])('fails, at its time limit, when it could never read %s', async (_source, breakIt) => {
    breakIt();
    await expect(hoursUntilStopped()).rejects.toThrow('without one successful');
    expect(hoursIn()).toBeGreaterThanOrEqual(11);
    expect(hoursIn()).toBeLessThan(11.1);
  });
});
