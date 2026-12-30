import type { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const authMocks = vi.hoisted(() => ({ getAuthenticatedUserId: vi.fn() }));
const membershipMocks = vi.hoisted(() => ({ getLeagueMembershipAccess: vi.fn() }));
const moveLock = vi.hoisted(() => ({
  findPlayersLockedForMove: vi.fn(),
  removePlayersFromOpenLineups: vi.fn(),
  describeLockedPlayers: (players: Array<{ name: string }>) =>
    `${players[0]?.name}'s game has started; he can be moved after the round ends.`,
}));

const transactionWindow = vi.hoisted(() => ({ getTransactionWindow: vi.fn() }));

const tx = vi.hoisted(() => ({
  $queryRaw: vi.fn().mockResolvedValue([]),
  league: { findUnique: vi.fn().mockResolvedValue({ activeSeasonId: 'season-1' }) },
  leagueBite: { findFirst: vi.fn() },
  // Not a Bloodsucker league: nobody waits on a Bloodsucker result (#1355).
  leagueSettings: { findFirst: vi.fn().mockResolvedValue(null) },
  leagueRosterPlayer: { deleteMany: vi.fn() },
  teamAction: { create: vi.fn() },
  leagueMember: { findMany: vi.fn() },
  player: { findMany: vi.fn() },
  socialMessage: { create: vi.fn() },
  socialOutboxEvent: { create: vi.fn() },
}));

const prismaMocks = vi.hoisted(() => ({
  $transaction: vi.fn(),
  leagueRosterPlayer: { findFirst: vi.fn(), deleteMany: vi.fn() },
  teamAction: { create: vi.fn(), update: vi.fn(), findUnique: vi.fn() },
}));

vi.mock('@/server/leagues/pendingTradeInvalidation', () => ({
  invalidatePendingTradesForPlayers: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('@/lib/serverAuth', () => ({ getAuthenticatedUserId: authMocks.getAuthenticatedUserId }));
vi.mock('@/server/leagues/membership', () => membershipMocks);
vi.mock('@/lib/prisma', () => ({ prisma: prismaMocks }));
vi.mock('@/lib/logger', () => ({ logger: { error: vi.fn(), info: vi.fn(), warn: vi.fn() } }));
vi.mock('next/cache', () => ({ revalidateTag: vi.fn() }));
vi.mock('@/server/players/playerIdentityService', () => ({
  resolveCanonicalPlayerIds: vi.fn(async () => new Map()),
}));
vi.mock('@/server/leagues/playerMoveLock', () => moveLock);
vi.mock('@/server/leagues/transactionWindow', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/server/leagues/transactionWindow')>()),
  getTransactionWindow: transactionWindow.getTransactionWindow,
}));

async function drop(): Promise<Response> {
  const { POST } = await import('@/app/api/leagues/[id]/actions/[userId]/route');
  const response = await POST(
    new Request('https://statly.test/api/leagues/league-1/actions/user-1', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ actionType: 'DROP_PLAYER', details: { playerId: 'player-1' } }),
    }) as NextRequest,
    { params: Promise.resolve({ id: 'league-1', userId: 'user-1' }) }
  );
  if (!response) throw new Error('POST returned no response');
  return response;
}

describe('team action drop commit', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    authMocks.getAuthenticatedUserId.mockResolvedValue('user-1');
    membershipMocks.getLeagueMembershipAccess.mockResolvedValue({
      isMember: true,
      memberId: 'member-1',
    });
    prismaMocks.leagueRosterPlayer.findFirst.mockResolvedValue({ playerId: 'player-1' });
    prismaMocks.$transaction.mockImplementation((work: (client: typeof tx) => unknown) => work(tx));
    tx.leagueRosterPlayer.deleteMany.mockResolvedValue({ count: 1 });
    tx.leagueBite.findFirst.mockResolvedValue(null);
    tx.teamAction.create.mockResolvedValue({ id: 'action-1' });
    tx.leagueMember.findMany.mockResolvedValue([{ id: 'member-1', teamName: 'Robbo Rockers' }]);
    tx.player.findMany.mockResolvedValue([{ id: 'player-1', name: 'Sam Walsh' }]);
    tx.socialMessage.create.mockResolvedValue({
      id: 'message-1',
      reactions: [],
      createdAt: new Date('2026-07-18T06:00:00.000Z'),
    });
    moveLock.findPlayersLockedForMove.mockResolvedValue({
      ok: true,
      lockedPlayers: [],
      earlierRounds: [],
    });
    moveLock.removePlayersFromOpenLineups.mockResolvedValue(1);
    transactionWindow.getTransactionWindow.mockResolvedValue({ open: true });
  });

  it('refuses with 403 when the caller has no active team in the league, and drops nothing', async () => {
    membershipMocks.getLeagueMembershipAccess.mockResolvedValue({ isMember: false });

    const response = await drop();

    expect(response.status).toBe(403);
    expect(prismaMocks.leagueRosterPlayer.findFirst).not.toHaveBeenCalled();
    expect(prismaMocks.$transaction).not.toHaveBeenCalled();
  });

  it("refuses with 409 during the Bloodsucker's exclusive window, and drops nothing", async () => {
    transactionWindow.getTransactionWindow.mockResolvedValue({
      open: false,
      code: 'BLOODSUCKER_WINDOW_OPEN',
      reason: 'The Bloodsucker has first pick of free agents until Mon 2 Mar, 1:00 pm AEDT.',
      closesAt: '2026-03-02T02:00:00.000Z',
    });

    const response = await drop();

    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toEqual({
      error: 'The Bloodsucker has first pick of free agents until Mon 2 Mar, 1:00 pm AEDT.',
      code: 'BLOODSUCKER_WINDOW_OPEN',
      closesAt: '2026-03-02T02:00:00.000Z',
    });
    expect(transactionWindow.getTransactionWindow).toHaveBeenCalledWith('league-1', prismaMocks, {
      memberId: 'member-1',
    });
    expect(prismaMocks.$transaction).not.toHaveBeenCalled();
  });

  it('re-checks the transaction window under the League lock and refuses a racing Bloodsucker window', async () => {
    transactionWindow.getTransactionWindow
      .mockResolvedValueOnce({ open: true })
      .mockResolvedValueOnce({
        open: false,
        code: 'BLOODSUCKER_WINDOW_OPEN',
        reason: 'The Bloodsucker has first pick of free agents.',
        closesAt: '2026-03-02T02:00:00.000Z',
      });

    const response = await drop();

    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({ code: 'BLOODSUCKER_WINDOW_OPEN' });
    expect(transactionWindow.getTransactionWindow).toHaveBeenNthCalledWith(2, 'league-1', tx, {
      memberId: 'member-1',
    });
    expect(tx.leagueRosterPlayer.deleteMany).not.toHaveBeenCalled();
  });

  it('refuses with 409 BITE_PENDING while a Bloodsucker bite on the member is open, under the League lock', async () => {
    tx.leagueBite.findFirst.mockResolvedValue({ id: 'bite-1' });

    const response = await drop();

    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({ code: 'BITE_PENDING' });
    expect(tx.$queryRaw).toHaveBeenCalled();
    expect(tx.leagueBite.findFirst).toHaveBeenCalledWith({
      where: {
        leagueId: 'league-1',
        seasonId: 'season-1',
        victimMemberId: 'member-1',
        status: { in: ['OPEN', 'WAITING_LOCK'] },
      },
      select: { id: true },
    });
    expect(tx.leagueRosterPlayer.deleteMany).not.toHaveBeenCalled();
  });

  it('still drops while the draft is not complete, as it always has', async () => {
    transactionWindow.getTransactionWindow.mockResolvedValue({
      open: false,
      code: 'DRAFT_NOT_COMPLETE',
      reason: 'Adds, waiver claims and trades open once the league draft is complete.',
    });

    expect((await drop()).status).toBe(200);
  });

  it("removes the dropped player's open lineup rows in the drop transaction", async () => {
    const response = await drop();

    expect(response.status).toBe(200);
    expect(moveLock.findPlayersLockedForMove).toHaveBeenCalledWith({
      leagueId: 'league-1',
      playerIds: ['player-1'],
      now: expect.any(Date),
    });
    expect(moveLock.removePlayersFromOpenLineups).toHaveBeenCalledWith(tx, {
      leagueId: 'league-1',
      memberId: 'member-1',
      playerIds: ['player-1'],
      earlierRounds: [],
      now: expect.any(Date),
    });
  });

  it("refuses with 409 when the player's game has started this round, and drops nothing", async () => {
    moveLock.findPlayersLockedForMove.mockResolvedValue({
      ok: true,
      lockedPlayers: [{ playerId: 'player-1', name: 'Sam Walsh' }],
    });

    const response = await drop();
    const body = await response.json();

    expect(response.status).toBe(409);
    expect(JSON.stringify(body)).toContain(
      "Sam Walsh's game has started; he can be moved after the round ends."
    );
    expect(prismaMocks.$transaction).not.toHaveBeenCalled();
  });

  it('refuses with 503 when match timing cannot be read during a round, and drops nothing', async () => {
    moveLock.findPlayersLockedForMove.mockResolvedValue({
      ok: false,
      error: 'Official AFL match timing is temporarily unavailable.',
    });

    const response = await drop();

    expect(response.status).toBe(503);
    expect(prismaMocks.$transaction).not.toHaveBeenCalled();
  });

  it('removes the roster row and writes the waiver hold in one transaction', async () => {
    const response = await drop();

    expect(response.status).toBe(200);
    expect(prismaMocks.$transaction).toHaveBeenCalledTimes(1);
    expect(tx.leagueRosterPlayer.deleteMany).toHaveBeenCalledWith({
      where: { leagueId: 'league-1', memberId: 'member-1', playerId: 'player-1' },
    });
    expect(tx.teamAction.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        leagueId: 'league-1',
        seasonId: 'season-1',
        memberId: 'member-1',
        actionType: 'DROP_PLAYER',
        details: { playerId: 'player-1' },
      }),
    });
    expect(prismaMocks.leagueRosterPlayer.deleteMany).not.toHaveBeenCalled();
    expect(prismaMocks.teamAction.create).not.toHaveBeenCalled();
  });

  it('posts the drop to league Activity in the same transaction', async () => {
    await drop();

    expect(tx.socialMessage.create).toHaveBeenCalledTimes(1);
    expect(tx.socialMessage.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          leagueId: 'league-1',
          seasonId: 'season-1',
          relatedEntityType: 'PLAYER_DROPPED',
          content: 'Robbo Rockers dropped Sam Walsh.',
        }),
      })
    );
  });

  it('refuses with 409 when the player already left the roster, instead of reporting a drop', async () => {
    tx.leagueRosterPlayer.deleteMany.mockResolvedValue({ count: 0 });

    const response = await drop();

    expect(response.status).toBe(409);
    expect(tx.teamAction.create).not.toHaveBeenCalled();
    expect(tx.socialMessage.create).not.toHaveBeenCalled();
  });

  it('answers 500 when the drop transaction fails', async () => {
    prismaMocks.$transaction.mockRejectedValue(new Error('connection lost'));

    const response = await drop();

    expect(response.status).toBe(500);
  });
});
