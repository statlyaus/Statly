import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const HOUR = 60 * 60 * 1000;
const START = new Date('2026-05-22T08:00:00.000Z'); // Friday 18:00 in Melbourne, the last run
const NOON = new Date('2026-05-23T02:00:00.000Z'); // Saturday 12:00 in Melbourne

const { store, end, pipelines } = vi.hoisted(() => ({
  store: { readLiveWindowMatches: vi.fn(), hasGameStartedSince: vi.fn() },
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
const finishedGame = { status: 'final', start_time_utc: '2026-05-22T10:30:00.000Z' }; // 20:30

describe('live guard run length', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(START);
    vi.stubEnv('DATABASE_URL', 'postgresql://unused.invalid/none');
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    store.readLiveWindowMatches.mockReset().mockResolvedValue([]);
    store.hasGameStartedSince.mockReset().mockResolvedValue(false);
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

  it('stops by itself after 6 hours when no game needs it', async () => {
    const hours = await hoursUntilStopped();
    expect(hours).toBeGreaterThanOrEqual(6);
    expect(hours).toBeLessThan(6.1);
  });

  it('stays past 6 hours until a night game can no longer post stats', async () => {
    store.readLiveWindowMatches.mockImplementation(async () =>
      hoursIn() >= 2.5 ? [finishedGame] : []
    );
    // 20:30 start plus the 6-hour stats window is 02:30, 8.5 hours into the run.
    const hours = await hoursUntilStopped();
    expect(hours).toBeGreaterThanOrEqual(8.5);
    expect(hours).toBeLessThan(8.6);
  });

  it('sweeps the season results before it stops, once the last window has closed', async () => {
    store.hasGameStartedSince.mockResolvedValue(true);
    store.readLiveWindowMatches.mockImplementation(async () =>
      hoursIn() < 7 ? [{ status: 'in_progress', start_time_utc: START.toISOString() }] : []
    );
    expect(await hoursUntilStopped()).toBeLessThan(7.1);
    expect(pipelines.results.mock.lastCall?.[0]).not.toHaveProperty('lastMatches');
  });

  it('sweeps at the start and again before it stops when a night game follows a quiet start', async () => {
    store.hasGameStartedSince.mockResolvedValue(true);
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

  it.each([
    ['the fixture', () => pipelines.fixture.mockRejectedValue(new Error('Footywire is down'))],
    ['PostgreSQL', () => store.readLiveWindowMatches.mockRejectedValue(new Error('refused'))],
  ])('fails, at its time limit, when it could never read %s', async (_source, breakIt) => {
    breakIt();
    await expect(hoursUntilStopped()).rejects.toThrow('without one successful');
    expect(hoursIn()).toBeGreaterThanOrEqual(11);
    expect(hoursIn()).toBeLessThan(11.1);
  });
});
