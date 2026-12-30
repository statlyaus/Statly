import { beforeEach, describe, expect, it, vi } from 'vitest';

const prismaMocks = vi.hoisted(() => ({
  leagueTradeThread: { findMany: vi.fn() },
  $transaction: vi.fn(),
  // The sweep for stranded commissioner reviews: none in these tests.
  $queryRaw: vi.fn().mockResolvedValue([]),
}));

vi.mock('@/lib/prisma', () => ({ prisma: prismaMocks }));
vi.mock('@/lib/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

import { LeagueBusyError } from '@/server/leagues/leagueRowLock';
import { invalidatePendingTradesForPlayers } from '@/server/leagues/rosterSwap';
import { processDueLeagueTrades } from '@/server/leagues/trades/tradeService';

describe('processDueLeagueTrades', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prismaMocks.$queryRaw.mockResolvedValue([]);
  });

  it('keeps processing due threads after one thread fails unexpectedly', async () => {
    prismaMocks.leagueTradeThread.findMany.mockResolvedValue([
      { id: 'thread-a', status: 'OPEN', version: 1 },
      { id: 'thread-c', status: 'OPEN', version: 1 },
    ]);
    const tx = {
      $queryRaw: vi.fn().mockResolvedValue([]),
      leagueTradeThread: { findFirst: vi.fn().mockResolvedValue(null) },
    };
    prismaMocks.$transaction
      .mockRejectedValueOnce(new Error('unique constraint failed'))
      .mockImplementationOnce(async (work: (client: typeof tx) => unknown) => work(tx));

    await expect(processDueLeagueTrades(new Date('2026-10-14T00:00:00Z'))).rejects.toThrow(
      '1 due league trade(s) failed to process'
    );

    expect(prismaMocks.$transaction).toHaveBeenCalledTimes(2);
    expect(tx.leagueTradeThread.findFirst).toHaveBeenCalledOnce();
  });

  it('waits for a busy league once, then skips its other threads for the run', async () => {
    prismaMocks.leagueTradeThread.findMany.mockResolvedValue([
      { id: 'thread-a1', leagueId: 'league-a', status: 'OPEN', version: 1 },
      { id: 'thread-a2', leagueId: 'league-a', status: 'OPEN', version: 1 },
      { id: 'thread-b1', leagueId: 'league-b', status: 'OPEN', version: 1 },
    ]);
    const tx = {
      $queryRaw: vi.fn().mockResolvedValue([]),
      leagueTradeThread: { findFirst: vi.fn().mockResolvedValue(null) },
    };
    prismaMocks.$transaction
      .mockRejectedValueOnce(new LeagueBusyError('league-a'))
      .mockImplementation(async (work: (client: typeof tx) => unknown) => work(tx));

    await expect(processDueLeagueTrades(new Date('2026-10-14T00:00:00Z'))).resolves.toBe(0);

    // thread-a1 found league-a busy; thread-a2 is not tried; thread-b1 is.
    expect(prismaMocks.$transaction).toHaveBeenCalledTimes(2);
    expect(tx.leagueTradeThread.findFirst).toHaveBeenCalledOnce();
  });

  it('starts no thread once its time budget is spent and leaves the rest for the next run', async () => {
    prismaMocks.leagueTradeThread.findMany.mockResolvedValue([
      { id: 'thread-a', leagueId: 'league-a', status: 'OPEN', version: 1 },
      { id: 'thread-b', leagueId: 'league-b', status: 'OPEN', version: 1 },
    ]);
    const tx = {
      $queryRaw: vi.fn().mockResolvedValue([]),
      leagueTradeThread: { findFirst: vi.fn().mockResolvedValue(null) },
    };
    let elapsed = 0;
    prismaMocks.$transaction.mockImplementation(async (work: (client: typeof tx) => unknown) => {
      elapsed += 20_000;
      return work(tx);
    });

    await processDueLeagueTrades(new Date('2026-10-14T00:00:00Z'), 50, {
      budgetMs: 15_000,
      clock: () => elapsed,
    });

    expect(prismaMocks.$transaction).toHaveBeenCalledOnce();
    // The stranded-review sweep is left for the next run too.
    expect(prismaMocks.$queryRaw).not.toHaveBeenCalled();
  });
});

describe('invalidatePendingTradesForPlayers', () => {
  it('clears the review window and writes an outbox row for each invalidated conflict', async () => {
    const tx = {
      leagueTradeThread: {
        findMany: vi
          .fn()
          .mockResolvedValue([
            { id: 'thread-b', currentOfferId: 'offer-b', status: 'PENDING_VETO_REVIEW' },
          ]),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      leagueTradeOffer: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
      leagueTradeEvent: {
        createManyAndReturn: vi.fn().mockResolvedValue([]),
        findMany: vi.fn().mockResolvedValue([]),
      },
      leagueTradeOutboxEvent: { createMany: vi.fn().mockResolvedValue({ count: 1 }) },
    };
    await invalidatePendingTradesForPlayers(tx as never, {
      leagueId: 'league-1',
      seasonId: 'season-1',
      playerIds: ['player-1'],
      reasonCode: 'PLAYER_TRADED_ELSEWHERE',
      excludeThreadId: 'thread-a',
      now: new Date('2026-10-14T00:00:00Z'),
    });

    expect(tx.leagueTradeThread.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['thread-b'] } },
      data: expect.objectContaining({ status: 'INVALIDATED', reviewEndsAt: null }),
    });
    expect(tx.leagueTradeOutboxEvent.createMany).toHaveBeenCalledWith({
      data: [
        {
          leagueId: 'league-1',
          seasonId: 'season-1',
          threadId: 'thread-b',
          offerId: 'offer-b',
          eventType: 'trade:invalidated',
          payloadJson: {
            threadId: 'thread-b',
            offerId: 'offer-b',
            status: 'INVALIDATED',
          },
        },
      ],
    });
  });
});
