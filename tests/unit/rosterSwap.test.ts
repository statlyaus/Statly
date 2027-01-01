import { beforeEach, describe, expect, it, vi } from 'vitest';

const lockMocks = vi.hoisted(() => ({
  findPlayersLockedForMove: vi.fn(),
  removePlayersFromOpenLineups: vi.fn(),
}));

vi.mock('@/server/leagues/playerMoveLock', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/server/leagues/playerMoveLock')>()),
  findPlayersLockedForMove: lockMocks.findPlayersLockedForMove,
  removePlayersFromOpenLineups: lockMocks.removePlayersFromOpenLineups,
}));

import {
  assertRosterPlayersMovable,
  swapRosterPlayers,
  type RosterSwapInput,
} from '@/server/leagues/rosterSwap';

const now = new Date('2026-11-11T00:00:00Z');

function makeTx(counts: { from: number; to: number }, conflicts: unknown[] = []) {
  return {
    leagueRosterPlayer: {
      updateMany: vi
        .fn()
        .mockResolvedValueOnce({ count: counts.from })
        .mockResolvedValueOnce({ count: counts.to }),
    },
    leagueTradeThread: {
      findMany: vi.fn().mockResolvedValue(conflicts),
      updateMany: vi.fn().mockResolvedValue({ count: conflicts.length }),
    },
    leagueTradeOffer: { updateMany: vi.fn().mockResolvedValue({ count: conflicts.length }) },
    leagueTradeEvent: {
      createManyAndReturn: vi.fn().mockResolvedValue([]),
      findMany: vi.fn().mockResolvedValue([]),
    },
    leagueTradeOutboxEvent: { createMany: vi.fn().mockResolvedValue({ count: conflicts.length }) },
  };
}

const bite: RosterSwapInput = {
  leagueId: 'league-1',
  seasonId: 'season-1',
  fromMemberId: 'loser',
  toMemberId: 'bloodsucker',
  fromPlayerIds: ['player-taken'],
  toPlayerIds: ['player-given'],
  acquiredBy: 'BLOODSUCKER',
  invalidationReason: 'PLAYER_BITTEN',
  earlierRounds: [],
  now,
};

describe('assertRosterPlayersMovable', () => {
  beforeEach(() => vi.clearAllMocks());

  it('refuses a swap that includes a player whose game has started', async () => {
    lockMocks.findPlayersLockedForMove.mockResolvedValue({
      ok: true,
      lockedPlayers: [{ playerId: 'player-taken', name: 'Sam Locked' }],
    });

    await expect(
      assertRosterPlayersMovable({ leagueId: 'league-1', playerIds: ['player-taken'], now })
    ).rejects.toMatchObject({ code: 'PLAYER_LOCKED', status: 409 });
  });

  it('refuses when match timing cannot be read', async () => {
    lockMocks.findPlayersLockedForMove.mockResolvedValue({ ok: false, error: 'no fixture' });

    await expect(
      assertRosterPlayersMovable({ leagueId: 'league-1', playerIds: ['player-taken'], now })
    ).rejects.toMatchObject({ code: 'TIMING_UNAVAILABLE', status: 503 });
  });

  it('returns the earlier open rounds, and how long they stand, when no player is locked', async () => {
    const validUntil = new Date('2026-07-19T04:00:00.000Z');
    lockMocks.findPlayersLockedForMove.mockResolvedValue({
      ok: true,
      lockedPlayers: [],
      earlierRounds: [],
      validUntil,
    });

    await expect(
      assertRosterPlayersMovable({ leagueId: 'league-1', playerIds: ['player-taken'], now })
    ).resolves.toEqual({ earlierRounds: [], validUntil });
  });
});

describe('swapRosterPlayers', () => {
  beforeEach(() => vi.clearAllMocks());

  it('moves each player only from its current owner and clears both lineups', async () => {
    const tx = makeTx({ from: 1, to: 1 });

    await swapRosterPlayers(tx as never, bite);

    expect(tx.leagueRosterPlayer.updateMany).toHaveBeenNthCalledWith(1, {
      where: { leagueId: 'league-1', memberId: 'loser', playerId: { in: ['player-taken'] } },
      data: { memberId: 'bloodsucker', acquiredBy: 'BLOODSUCKER', acquiredAt: now },
    });
    expect(tx.leagueRosterPlayer.updateMany).toHaveBeenNthCalledWith(2, {
      where: { leagueId: 'league-1', memberId: 'bloodsucker', playerId: { in: ['player-given'] } },
      data: { memberId: 'loser', acquiredBy: 'BLOODSUCKER', acquiredAt: now },
    });
    expect(lockMocks.removePlayersFromOpenLineups).toHaveBeenCalledWith(tx, {
      leagueId: 'league-1',
      memberId: 'loser',
      playerIds: ['player-taken'],
      earlierRounds: [],
      now,
    });
    expect(lockMocks.removePlayersFromOpenLineups).toHaveBeenCalledWith(tx, {
      leagueId: 'league-1',
      memberId: 'bloodsucker',
      playerIds: ['player-given'],
      earlierRounds: [],
      now,
    });
  });

  it('fails with ROSTER_CHANGED when a player changed owner concurrently', async () => {
    const tx = makeTx({ from: 1, to: 0 });

    await expect(swapRosterPlayers(tx as never, bite)).rejects.toMatchObject({
      code: 'ROSTER_CHANGED',
      status: 409,
    });
    expect(lockMocks.removePlayersFromOpenLineups).not.toHaveBeenCalled();
    expect(tx.leagueTradeThread.findMany).not.toHaveBeenCalled();
  });

  it("invalidates pending trades for the swapped players in the swap's season (NFR-4) with the caller reason", async () => {
    const tx = makeTx({ from: 1, to: 1 }, [
      { id: 'thread-b', currentOfferId: 'offer-b', status: 'OPEN', version: 2 },
    ]);

    await swapRosterPlayers(tx as never, bite);

    expect(tx.leagueTradeThread.findMany).toHaveBeenCalledWith({
      where: {
        leagueId: 'league-1',
        seasonId: 'season-1',
        status: { in: ['OPEN', 'PENDING_ADMIN_REVIEW', 'PENDING_VETO_REVIEW'] },
        currentOffer: {
          players: { some: { playerId: { in: ['player-taken', 'player-given'] } } },
        },
      },
      select: { id: true, currentOfferId: true, status: true, version: true },
    });
    expect(tx.leagueTradeEvent.createManyAndReturn).toHaveBeenCalledWith({
      data: [expect.objectContaining({ threadId: 'thread-b', reasonCode: 'PLAYER_BITTEN' })],
      select: { id: true },
    });
    expect(tx.leagueTradeOutboxEvent.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          leagueId: 'league-1',
          seasonId: 'season-1',
          threadId: 'thread-b',
          eventType: 'trade:invalidated',
        }),
      ],
    });
  });

  it('leaves the completing trade thread out of invalidation', async () => {
    const tx = makeTx({ from: 1, to: 1 });

    await swapRosterPlayers(tx as never, { ...bite, excludeThreadId: 'thread-a' });

    expect(tx.leagueTradeThread.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: { not: 'thread-a' } }),
      })
    );
  });
});
