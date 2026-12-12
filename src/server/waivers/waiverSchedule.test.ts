import { describe, expect, it, vi } from 'vitest';

const groupByMock = vi.fn();
vi.mock('@/lib/prisma', () => ({
  prisma: { teamAction: { groupBy: (...args: unknown[]) => groupByMock(...args) } },
}));
vi.mock('@/lib/logger', () => ({ logger: { error: vi.fn(), info: vi.fn(), warn: vi.fn() } }));

import { isWaiverRunHour, processDueLeagueWaivers } from './waiverSchedule';

describe('daily waiver run hour', () => {
  it.each([
    // Melbourne daylight saving (UTC+11): 6 am on 15 January is 19:00 UTC on the 14th.
    ['2026-01-14T18:59:59Z', false],
    ['2026-01-14T19:00:00Z', true],
    ['2026-01-14T19:59:59Z', true],
    ['2026-01-14T20:00:00Z', false],
    // Melbourne standard time (UTC+10): 6 am on 15 July is 20:00 UTC on the 14th.
    ['2026-07-14T19:00:00Z', false],
    ['2026-07-14T20:00:00Z', true],
    ['2026-07-14T21:00:00Z', false],
  ])('at %s is %s', (instant, expected) => {
    expect(isWaiverRunHour(new Date(instant))).toBe(expected);
  });
});

describe('daily waiver run across leagues', () => {
  // 7 am on 15 July in Melbourne (UTC+10); that day's run was 6 am, 20:00 UTC on the 14th.
  const SEVEN_AM = new Date('2026-07-14T21:00:00Z');
  const SIX_AM_RUN = new Date('2026-07-14T20:00:00Z');
  const okLeague = vi.fn(async () => ({ processed: 2, results: [] }));

  it('keeps processing other leagues and reports the leagues that failed', async () => {
    groupByMock.mockResolvedValue([{ leagueId: 'league-a' }, { leagueId: 'league-b' }]);
    const service = {
      processLeague: vi.fn(async ({ leagueId }: { leagueId: string }) => {
        if (leagueId === 'league-a') throw new Error('database unavailable');
        return { processed: 2, results: [] };
      }),
    };

    const run = await processDueLeagueWaivers(new Date('2026-07-14T20:00:00Z'), service);

    expect(run).toEqual({
      ran: true,
      leagues: [{ leagueId: 'league-b', processed: 2, results: [] }],
      failedLeagueIds: ['league-a'],
      deferredLeagueIds: [],
    });
  });

  it('settles only claims due by the latest 6 am run, at any later tick that day', async () => {
    groupByMock.mockResolvedValue([{ leagueId: 'league-a' }]);
    const service = { processLeague: okLeague };

    await processDueLeagueWaivers(SEVEN_AM, service);

    const where = groupByMock.mock.calls.at(-1)?.[0].where;
    expect(where.OR).toEqual([{ processingAt: null }, { processingAt: { lte: SIX_AM_RUN } }]);
    expect(service.processLeague).toHaveBeenCalledWith({ leagueId: 'league-a', dueBy: SIX_AM_RUN });
  });

  it('defers the leagues it has no time left to start', async () => {
    groupByMock.mockResolvedValue([
      { leagueId: 'league-a' },
      { leagueId: 'league-b' },
      { leagueId: 'league-c' },
    ]);
    let now = 0;
    const service = {
      processLeague: vi.fn(async () => {
        now += 15_000;
        return { processed: 1, results: [] };
      }),
    };

    const run = await processDueLeagueWaivers(SEVEN_AM, service, {
      budgetMs: 20_000,
      clock: () => now,
    });

    expect(run.leagues.map((league) => league.leagueId)).toEqual(['league-a', 'league-b']);
    expect(run.deferredLeagueIds).toEqual(['league-c']);
    expect(run.failedLeagueIds).toEqual([]);
  });

  it('does no work when no claim is due', async () => {
    groupByMock.mockResolvedValue([]);
    const service = { processLeague: vi.fn() };

    await expect(processDueLeagueWaivers(SEVEN_AM, service)).resolves.toEqual({
      ran: false,
      leagues: [],
      failedLeagueIds: [],
      deferredLeagueIds: [],
    });
    expect(service.processLeague).not.toHaveBeenCalled();
  });
});
