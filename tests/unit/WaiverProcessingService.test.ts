import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/server/leagues/pendingTradeInvalidation', () => ({
  invalidatePendingTradesForPlayers: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('@/server/leagues/moveNotices', () => ({
  writeWaiverNotice: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('@/lib/firebaseAdmin', () => ({
  adminDb: {},
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {},
}));

const moveLock = vi.hoisted(() => ({
  findPlayersLockedForMove: vi
    .fn()
    .mockResolvedValue({ ok: true, lockedPlayers: [], earlierRounds: [] }),
  removePlayersFromOpenLineups: vi.fn().mockResolvedValue(0),
  describeLockedPlayers: (players: Array<{ name: string }>) =>
    `${players[0]?.name}'s game has started; he can be moved after the round ends.`,
}));
vi.mock('@/server/leagues/playerMoveLock', () => moveLock);

vi.mock('@/lib/logger', () => ({
  logger: {
    error: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
  },
}));

import {
  buildAdvancedWaiverPriorityUpdates,
  PrismaWaiverClaimStore,
  sortWaiverClaims,
  WaiverProcessingService,
  type WaiverClaim,
} from '@/server/waivers/WaiverProcessingService';

function claim(overrides: Partial<WaiverClaim> = {}): WaiverClaim {
  return {
    id: 'claim-1',
    leagueId: 'league-1',
    userId: 'user-1',
    teamId: 'member-1',
    playerId: 'free-player',
    priority: 1,
    status: 'PENDING',
    createdAt: new Date('2026-06-23T10:00:00.000Z'),
    ...overrides,
  };
}

// The where-filter every waiver priority and claim query carries: the league's active season.
const ACTIVE_SEASON = { season: { activeForLeague: { is: { id: 'league-1' } } } };

function createDbMock() {
  const tx = {
    // The League row lock settlement takes first.
    $queryRaw: vi.fn().mockResolvedValue([]),
    // No Bloodsucker bite is waiting on the claimant unless a test says so (BR-30).
    leagueBite: { findFirst: vi.fn().mockResolvedValue(null) },
    // Not a Bloodsucker league: nobody waits on a Bloodsucker result (#1355).
    leagueSettings: { findFirst: vi.fn().mockResolvedValue(null) },
    league: {
      findUnique: vi.fn().mockResolvedValue({
        id: 'league-1',
        activeSeasonId: 'season-1',
        settings: { rosterSize: 2, benchSize: 0 },
      }),
    },
    leagueMember: {
      findFirst: vi.fn().mockResolvedValue({
        id: 'member-1',
        userId: 'user-1',
        isActive: true,
        status: 'ACTIVE',
      }),
    },
    leagueRosterPlayer: {
      count: vi.fn().mockResolvedValue(2),
      deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
      findFirst: vi.fn(async ({ where }: { where: { playerId?: unknown; memberId?: string } }) => {
        const playerIds =
          where.playerId && typeof where.playerId === 'object' && 'in' in where.playerId
            ? (where.playerId as { in: string[] }).in
            : [where.playerId];
        if (playerIds.includes('free-player')) return null;
        if (playerIds.includes('old-player') && where.memberId === 'member-1') {
          return { playerId: 'old-player', memberId: 'member-1' };
        }
        return null;
      }),
      create: vi.fn().mockResolvedValue({ id: 'roster-player-1' }),
    },
    player: {
      findMany: vi
        .fn()
        .mockResolvedValue([
          { id: 'free-player', name: 'Free Player', club: 'Test Club', position: 'MID' },
        ]),
    },
    teamAction: {
      create: vi.fn().mockResolvedValue({ id: 'drop-hold-1' }),
    },
  };

  return {
    tx,
    db: {
      ...tx,
      $transaction: vi.fn((work: (client: typeof tx) => Promise<unknown>) => work(tx)),
    },
  };
}

function createClaimStoreMock() {
  return {
    acquireProcessingLease: vi.fn().mockResolvedValue(new Date('2026-06-24T10:00:00.000Z')),
    releaseProcessingLease: vi.fn().mockResolvedValue(undefined),
    loadWaiverSettings: vi.fn().mockResolvedValue({ system: 'PRIORITY' }),
    loadPendingClaims: vi.fn().mockResolvedValue([]),
    claimPending: vi.fn().mockResolvedValue(new Date('2026-06-24T10:00:00.000Z')),
    rejectClaim: vi.fn().mockResolvedValue(undefined),
    debitFaabInTransaction: vi.fn().mockResolvedValue({ ok: true }),
    completeClaim: vi.fn().mockResolvedValue(undefined),
    recordActivity: vi.fn().mockResolvedValue(undefined),
  };
}

// What a submit reads first: the League row lock, then a transaction window that is open.
const openLeague = () => ({
  $queryRaw: vi.fn().mockResolvedValue([]),
  draft: {
    findFirst: vi.fn().mockResolvedValue({
      id: 'draft-1',
      status: 'COMPLETED',
      completedAt: new Date('2026-03-01T00:00:00.000Z'),
      seasonId: 'season-1',
      league: { settings: { leagueFormat: 'STANDARD' } },
    }),
  },
});

function createSubmitDbMock() {
  const db = {
    ...openLeague(),
    league: {
      findUnique: vi.fn().mockResolvedValue({
        activeSeasonId: 'season-1',
        settings: { rosterSize: 2, benchSize: 1 },
      }),
    },
    leagueRosterPlayer: {
      count: vi.fn().mockResolvedValue(2),
      findFirst: vi.fn(async ({ where }: { where: { playerId: { in: string[] } } }) =>
        where.playerId.in.includes('old-player') ? { playerId: 'old-player' } : null
      ),
    },
    player: { findMany: vi.fn().mockResolvedValue([]) },
    leagueMember: {
      findFirst: vi
        .fn()
        .mockResolvedValue({ id: 'member-1', userId: 'user-1', isActive: true, status: 'ACTIVE' }),
      findMany: vi
        .fn()
        .mockResolvedValue([
          { id: 'member-1', userId: 'user-1', draftSlot: 1, joinedAt: new Date() },
        ]),
    },
    teamAction: {
      create: vi.fn().mockResolvedValue({ id: 'action-1' }),
      findFirst: vi.fn().mockResolvedValue(null),
      update: vi.fn().mockResolvedValue({ id: 'action-1' }),
    },
    waiverPriority: {
      findMany: vi
        .fn()
        .mockResolvedValue([
          { memberId: 'member-1', priority: 1, remainingFAAB: 100, pendingBidTotal: 7 },
        ])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([
          { memberId: 'member-1', priority: 1, remainingFAAB: 100, pendingBidTotal: 7 },
        ]),
      createMany: vi.fn().mockResolvedValue({ count: 1 }),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    pick: {
      groupBy: vi.fn().mockResolvedValue([{ memberId: 'member-1', _max: { overall: 1 } }]),
    },
    $transaction: vi.fn((work: (client: unknown) => Promise<unknown>) => work(db)),
  };
  return db;
}

describe('WaiverProcessingService', () => {
  beforeEach(() => {
    moveLock.findPlayersLockedForMove.mockReset();
    moveLock.findPlayersLockedForMove.mockResolvedValue({
      ok: true,
      lockedPlayers: [],
      earlierRounds: [],
    });
  });

  it('writes successful waiver ownership to canonical Prisma roster tables', async () => {
    const { db, tx } = createDbMock();
    const claimStore = createClaimStoreMock();
    const service = new WaiverProcessingService(db as never, claimStore);

    const result = await service.processClaims({
      leagueId: 'league-1',
      waiverSettings: { system: 'PRIORITY' },
      claims: [claim({ dropPlayerId: 'old-player' })],
    });

    expect(result.results).toEqual([{ id: 'claim-1', status: 'SUCCESSFUL' }]);
    expect(tx.leagueRosterPlayer.deleteMany).toHaveBeenCalledWith({
      where: { leagueId: 'league-1', memberId: 'member-1', playerId: 'old-player' },
    });
    expect(tx.teamAction.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        leagueId: 'league-1',
        memberId: 'member-1',
        actionType: 'DROP_PLAYER',
        status: 'PENDING',
        details: expect.objectContaining({ playerId: 'old-player' }),
        processingAt: expect.any(Date),
      }),
      select: { id: true },
    });
    // A create, never an upsert: an owned player is refused, not taken (#1281 E3).
    expect(tx.leagueRosterPlayer.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        leagueId: 'league-1',
        memberId: 'member-1',
        playerId: 'free-player',
        acquiredBy: 'WAIVER',
      }),
    });
    expect(tx.$queryRaw).toHaveBeenCalled();
    expect(claimStore.claimPending).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ id: 'claim-1' })
    );
    expect(claimStore.completeClaim).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ id: 'claim-1' }),
      false
    );
    expect(claimStore.recordActivity).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ leagueId: 'league-1', type: 'waiver-successful' })
    );
    expect(db.$transaction).toHaveBeenCalledTimes(1);
  });

  it('drops a player whose roster row is still stored under an alias id', async () => {
    const { db, tx } = createDbMock();
    Object.assign(tx, {
      playerExternalIdentity: {
        findUnique: vi.fn(({ where }: { where: { provider_externalId: { externalId: string } } }) =>
          Promise.resolve(
            where.provider_externalId.externalId === 'retired-old-player'
              ? { playerId: 'old-player' }
              : null
          )
        ),
      },
    });
    tx.leagueRosterPlayer.findFirst.mockImplementation(
      async ({ where }: { where: { playerId?: unknown; memberId?: string } }) => {
        const ids = (where.playerId as { in?: string[] } | undefined)?.in ?? [];
        return ids.includes('retired-old-player') && where.memberId === 'member-1'
          ? { playerId: 'retired-old-player', memberId: 'member-1' }
          : null;
      }
    );
    const claimStore = createClaimStoreMock();
    const service = new WaiverProcessingService(db as never, claimStore);

    const result = await service.processClaims({
      leagueId: 'league-1',
      waiverSettings: { system: 'PRIORITY' },
      claims: [claim({ dropPlayerId: 'retired-old-player' })],
    });

    expect(result.results).toEqual([{ id: 'claim-1', status: 'SUCCESSFUL' }]);
    expect(tx.leagueRosterPlayer.deleteMany).toHaveBeenCalledWith({
      where: { leagueId: 'league-1', memberId: 'member-1', playerId: 'retired-old-player' },
    });
  });

  it('drops canonical ownership when a pending claim contains a retired alias', async () => {
    const { db, tx } = createDbMock();
    Object.assign(tx, {
      playerExternalIdentity: {
        findUnique: vi.fn(({ where }: { where: { provider_externalId: { externalId: string } } }) =>
          Promise.resolve(
            where.provider_externalId.externalId === 'retired-old-player'
              ? { playerId: 'old-player' }
              : null
          )
        ),
      },
    });
    const claimStore = createClaimStoreMock();
    const service = new WaiverProcessingService(db as never, claimStore);

    const result = await service.processClaims({
      leagueId: 'league-1',
      waiverSettings: { system: 'PRIORITY' },
      claims: [claim({ dropPlayerId: 'retired-old-player' })],
    });

    expect(result.results).toEqual([{ id: 'claim-1', status: 'SUCCESSFUL' }]);
    expect(tx.leagueRosterPlayer.deleteMany).toHaveBeenCalledWith({
      where: { leagueId: 'league-1', memberId: 'member-1', playerId: 'old-player' },
    });
    expect(tx.teamAction.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        details: expect.objectContaining({ playerId: 'old-player' }),
      }),
      select: { id: true },
    });
  });

  it('fails a claim before ownership transfer when the roster is full and no drop player is supplied', async () => {
    const { db, tx } = createDbMock();
    const claimStore = createClaimStoreMock();
    const service = new WaiverProcessingService(db as never, claimStore);

    const result = await service.processClaims({
      leagueId: 'league-1',
      waiverSettings: { system: 'PRIORITY' },
      claims: [claim()],
    });

    expect(result.results).toEqual([
      { id: 'claim-1', status: 'FAILED', reason: 'Roster limit reached' },
    ]);
    expect(tx.leagueRosterPlayer.create).not.toHaveBeenCalled();
    expect(claimStore.rejectClaim).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ id: 'claim-1' }),
      false,
      'Roster limit reached'
    );
    expect(claimStore.recordActivity).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ type: 'waiver-failed', reason: 'Roster limit reached' })
    );
    expect(claimStore.completeClaim).not.toHaveBeenCalled();
  });

  it('counts the bench in roster capacity, as the draft does', async () => {
    // A default league drafts rosterSize + benchSize players, so a full team holds 22.
    const { db, tx } = createDbMock();
    tx.league.findUnique.mockResolvedValue({
      id: 'league-1',
      activeSeasonId: 'season-1',
      settings: { rosterSize: 18, benchSize: 4 },
    });
    tx.leagueRosterPlayer.count.mockResolvedValue(21);
    const service = new WaiverProcessingService(db as never, createClaimStoreMock());

    const result = await service.processClaims({
      leagueId: 'league-1',
      waiverSettings: { system: 'PRIORITY' },
      claims: [claim()],
    });

    expect(result.results).toEqual([{ id: 'claim-1', status: 'SUCCESSFUL' }]);
    expect(tx.leagueRosterPlayer.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ memberId: 'member-1', playerId: 'free-player' }),
      })
    );
    expect(tx.leagueRosterPlayer.deleteMany).not.toHaveBeenCalled();
  });

  it('awards an add-with-drop claim to a team holding a full drafted roster and bench', async () => {
    const { db, tx } = createDbMock();
    tx.league.findUnique.mockResolvedValue({
      id: 'league-1',
      activeSeasonId: 'season-1',
      settings: { rosterSize: 18, benchSize: 4 },
    });
    tx.leagueRosterPlayer.count.mockResolvedValue(22);
    const service = new WaiverProcessingService(db as never, createClaimStoreMock());

    const result = await service.processClaims({
      leagueId: 'league-1',
      waiverSettings: { system: 'PRIORITY' },
      claims: [claim({ dropPlayerId: 'old-player' })],
    });

    expect(result.results).toEqual([{ id: 'claim-1', status: 'SUCCESSFUL' }]);
  });

  it('holds a claim that drops a player, unsettled, while a Bloodsucker bite on the claimant is open', async () => {
    const { db, tx } = createDbMock();
    tx.leagueBite.findFirst.mockResolvedValue({ id: 'bite-1' });
    const claimStore = createClaimStoreMock();
    const service = new WaiverProcessingService(db as never, claimStore);

    const result = await service.processClaims({
      leagueId: 'league-1',
      waiverSettings: { system: 'PRIORITY' },
      claims: [claim({ dropPlayerId: 'old-player' })],
    });

    expect(result.results).toEqual([]);
    expect(tx.leagueBite.findFirst).toHaveBeenCalledWith({
      where: {
        leagueId: 'league-1',
        seasonId: 'season-1',
        victimMemberId: 'member-1',
        status: { in: ['OPEN', 'WAITING_LOCK'] },
      },
      select: { id: true },
    });
    expect(claimStore.claimPending).not.toHaveBeenCalled();
    expect(tx.leagueRosterPlayer.deleteMany).not.toHaveBeenCalled();
  });

  it('refuses an add with no drop when the roster and bench are full', async () => {
    const { db, tx } = createDbMock();
    tx.league.findUnique.mockResolvedValue({
      id: 'league-1',
      activeSeasonId: 'season-1',
      settings: { rosterSize: 18, benchSize: 4 },
    });
    tx.leagueRosterPlayer.count.mockResolvedValue(22);
    const service = new WaiverProcessingService(db as never, createClaimStoreMock());

    const result = await service.processClaims({
      leagueId: 'league-1',
      waiverSettings: { system: 'PRIORITY' },
      claims: [claim()],
    });

    expect(result.results).toEqual([
      { id: 'claim-1', status: 'FAILED', reason: 'Roster limit reached' },
    ]);
  });

  it('rejects, without awarding or debiting, a pending claim of a member removed from the league', async () => {
    const { db, tx } = createDbMock();
    tx.leagueMember.findFirst.mockResolvedValue({
      id: 'member-1',
      userId: 'user-1',
      isActive: false,
      status: 'REMOVED',
    });
    const claimStore = createClaimStoreMock();
    const service = new WaiverProcessingService(db as never, claimStore);

    const result = await service.processClaims({
      leagueId: 'league-1',
      waiverSettings: { system: 'FAAB', faabBudget: 100 },
      claims: [claim({ bidAmount: 12, dropPlayerId: 'old-player' })],
    });

    expect(result.results).toEqual([
      { id: 'claim-1', status: 'FAILED', reason: 'Team no longer active' },
    ]);
    expect(tx.leagueRosterPlayer.create).not.toHaveBeenCalled();
    expect(tx.leagueRosterPlayer.deleteMany).not.toHaveBeenCalled();
    expect(claimStore.debitFaabInTransaction).not.toHaveBeenCalled();
    expect(claimStore.rejectClaim).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ id: 'claim-1', bidAmount: 12 }),
      true,
      expect.any(String)
    );
  });

  it('does not debit FAAB when canonical roster validation fails', async () => {
    const { db, tx } = createDbMock();
    const claimStore = createClaimStoreMock();
    const service = new WaiverProcessingService(db as never, claimStore);

    const result = await service.processClaims({
      leagueId: 'league-1',
      waiverSettings: { system: 'FAAB', faabBudget: 100 },
      claims: [claim({ bidAmount: 12 })],
    });

    expect(result.results).toEqual([
      { id: 'claim-1', status: 'FAILED', reason: 'Roster limit reached' },
    ]);
    expect(claimStore.debitFaabInTransaction).not.toHaveBeenCalled();
    expect(claimStore.rejectClaim).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ id: 'claim-1', bidAmount: 12 }),
      true,
      expect.any(String)
    );
  });

  it('rejects a claim the FAAB debit refuses, without touching the roster', async () => {
    const { db, tx } = createDbMock();
    const claimStore = createClaimStoreMock();
    claimStore.debitFaabInTransaction.mockResolvedValue({ ok: false, reason: 'Insufficient FAAB' });
    const service = new WaiverProcessingService(db as never, claimStore);

    const result = await service.processClaims({
      leagueId: 'league-1',
      waiverSettings: { system: 'FAAB', faabBudget: 100 },
      claims: [claim({ dropPlayerId: 'old-player', bidAmount: 12 })],
    });

    expect(result.results).toEqual([
      { id: 'claim-1', status: 'FAILED', reason: 'Insufficient FAAB' },
    ]);
    expect(claimStore.rejectClaim).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ id: 'claim-1' }),
      true,
      expect.any(String)
    );
    expect(tx.leagueRosterPlayer.create).not.toHaveBeenCalled();
    expect(tx.leagueRosterPlayer.deleteMany).not.toHaveBeenCalled();
  });

  it('skips a claim another run already settled', async () => {
    const { db, tx } = createDbMock();
    const claimStore = createClaimStoreMock();
    claimStore.claimPending.mockResolvedValue(null);
    const service = new WaiverProcessingService(db as never, claimStore);

    const result = await service.processClaims({
      leagueId: 'league-1',
      waiverSettings: { system: 'FAAB', faabBudget: 100 },
      claims: [claim({ dropPlayerId: 'old-player', bidAmount: 12 })],
    });

    expect(result).toEqual({ processed: 0, results: [] });
    expect(claimStore.debitFaabInTransaction).not.toHaveBeenCalled();
    expect(tx.leagueRosterPlayer.create).not.toHaveBeenCalled();
    expect(claimStore.recordActivity).not.toHaveBeenCalled();
  });

  it('records each outcome after its own commit, in the order the claims settled', async () => {
    const { db, tx } = createDbMock();
    tx.league.findUnique.mockResolvedValue({
      id: 'league-1',
      activeSeasonId: 'season-1',
      settings: { rosterSize: 10, benchSize: 0 },
    });
    tx.leagueRosterPlayer.findFirst
      .mockResolvedValueOnce({ playerId: 'free-player', memberId: 'member-9' })
      .mockResolvedValue(null);
    const claimStore = createClaimStoreMock();
    const service = new WaiverProcessingService(db as never, claimStore);

    await service.processClaims({
      leagueId: 'league-1',
      waiverSettings: { system: 'PRIORITY' },
      claims: [
        claim({ id: 'claim-2', userId: 'user-2', teamId: 'member-2', priority: 2 }),
        claim({ id: 'claim-1', priority: 1 }),
      ],
    });

    expect(claimStore.recordActivity.mock.calls).toEqual([
      [
        {
          leagueId: 'league-1',
          claim: expect.objectContaining({ id: 'claim-1' }),
          type: 'waiver-failed',
          reason: 'Player already owned',
        },
      ],
      [
        {
          leagueId: 'league-1',
          claim: expect.objectContaining({ id: 'claim-2' }),
          type: 'waiver-successful',
        },
      ],
    ]);
    const [firstCommit, secondCommit] = db.$transaction.mock.invocationCallOrder;
    const [firstRecord, secondRecord] = claimStore.recordActivity.mock.invocationCallOrder;
    const order = [firstCommit!, firstRecord!, secondCommit!, secondRecord!];
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it('settles nothing, and says so, while another run holds the lease', async () => {
    const { db } = createDbMock();
    const claimStore = createClaimStoreMock();
    claimStore.acquireProcessingLease.mockResolvedValue(null);
    const service = new WaiverProcessingService(db as never, claimStore);

    await expect(service.processLeague({ leagueId: 'league-1' })).resolves.toEqual({
      processed: 0,
      results: [],
      alreadyRunning: true,
    });
    expect(claimStore.loadPendingClaims).not.toHaveBeenCalled();
    expect(claimStore.releaseProcessingLease).not.toHaveBeenCalled();
  });

  it('leaves the run to fail, unsettled, when a claim transaction throws', async () => {
    const { db, tx } = createDbMock();
    tx.leagueRosterPlayer.create.mockRejectedValueOnce(new Error('connection lost'));
    const claimStore = createClaimStoreMock();
    const service = new WaiverProcessingService(db as never, claimStore);

    await expect(
      service.processClaims({
        leagueId: 'league-1',
        waiverSettings: { system: 'PRIORITY' },
        claims: [claim({ dropPlayerId: 'old-player' })],
      })
    ).rejects.toThrow('connection lost');
    expect(claimStore.recordActivity).not.toHaveBeenCalled();
  });

  it('rolls the claim back, unsettled, when the drop player left the roster mid-settlement', async () => {
    const { db, tx } = createDbMock();
    tx.leagueRosterPlayer.deleteMany.mockResolvedValueOnce({ count: 0 });
    const claimStore = createClaimStoreMock();
    const service = new WaiverProcessingService(db as never, claimStore);

    await expect(
      service.processClaims({
        leagueId: 'league-1',
        waiverSettings: { system: 'PRIORITY' },
        claims: [claim({ dropPlayerId: 'old-player' })],
      })
    ).rejects.toThrow('left the roster mid-settlement');
    expect(tx.leagueRosterPlayer.create).not.toHaveBeenCalled();
    expect(claimStore.recordActivity).not.toHaveBeenCalled();
  });

  it("removes the dropped player's open lineup rows when the claim settles", async () => {
    const { db, tx } = createDbMock();
    const service = new WaiverProcessingService(db as never, createClaimStoreMock());

    await service.processClaims({
      leagueId: 'league-1',
      waiverSettings: { system: 'PRIORITY' },
      claims: [claim({ dropPlayerId: 'old-player' })],
    });

    expect(moveLock.findPlayersLockedForMove).toHaveBeenCalledWith({
      leagueId: 'league-1',
      playerIds: ['free-player', 'old-player'],
      now: expect.any(Date),
    });
    expect(moveLock.removePlayersFromOpenLineups).toHaveBeenCalledWith(tx, {
      leagueId: 'league-1',
      memberId: 'member-1',
      playerIds: ['old-player'],
      earlierRounds: [],
      now: expect.any(Date),
    });
  });

  it('reads the active players and checks match timing once per run, not once per claim', async () => {
    const { db } = createDbMock();
    const service = new WaiverProcessingService(db as never, createClaimStoreMock());

    await service.processClaims({
      leagueId: 'league-1',
      waiverSettings: { system: 'PRIORITY' },
      claims: [
        claim({ id: 'claim-1', dropPlayerId: 'old-player' }),
        claim({ id: 'claim-2', userId: 'user-2', teamId: 'member-2', playerId: 'other-player' }),
        claim({ id: 'claim-3', userId: 'user-3', teamId: 'member-3', playerId: 'third-player' }),
      ],
    });

    expect(db.player.findMany).toHaveBeenCalledOnce();
    expect(moveLock.findPlayersLockedForMove).toHaveBeenCalledOnce();
    expect(moveLock.findPlayersLockedForMove).toHaveBeenCalledWith({
      leagueId: 'league-1',
      playerIds: ['free-player', 'old-player', 'other-player', 'third-player'],
      now: expect.any(Date),
    });
  });

  it('judges the same claim again, before any later one, when a match starts as it waits', async () => {
    const open = { ok: true, lockedPlayers: [], earlierRounds: [] };
    moveLock.findPlayersLockedForMove
      .mockResolvedValueOnce({ ...open, validUntil: new Date(Date.now() - 1) })
      .mockResolvedValue({ ...open, validUntil: null });
    const { db } = createDbMock();
    const claimStore = createClaimStoreMock();
    const result = await new WaiverProcessingService(db as never, claimStore).processClaims({
      leagueId: 'league-1',
      waiverSettings: { system: 'PRIORITY' },
      claims: [
        claim({ id: 'claim-1', dropPlayerId: 'old-player', priority: 1 }),
        claim({ id: 'claim-2', userId: 'user-2', teamId: 'member-2', priority: 2 }),
      ],
    });

    expect(moveLock.findPlayersLockedForMove).toHaveBeenCalledTimes(2);
    expect(result.results.map(({ id }) => id)).toEqual(['claim-1', 'claim-2']);
    expect(result.results[0]?.status).toBe('SUCCESSFUL');
    expect(claimStore.claimPending).toHaveBeenCalledTimes(2);
  });

  it('fails a claim whose drop player started as it waited, at once and uncharged', async () => {
    const open = { ok: true, earlierRounds: [] };
    moveLock.findPlayersLockedForMove
      .mockResolvedValueOnce({ ...open, lockedPlayers: [], validUntil: new Date(Date.now() - 1) })
      .mockResolvedValue({
        ...open,
        lockedPlayers: [{ playerId: 'old-player', name: 'Old Player' }],
        validUntil: null,
      });
    const { db, tx } = createDbMock();
    const claimStore = createClaimStoreMock();
    const result = await new WaiverProcessingService(db as never, claimStore).processClaims({
      leagueId: 'league-1',
      waiverSettings: { system: 'FAAB', faabBudget: 100 },
      claims: [claim({ dropPlayerId: 'old-player', bidAmount: 12 })],
    });

    expect(result.results).toEqual([
      {
        id: 'claim-1',
        status: 'FAILED',
        reason: "Old Player's game has started; he can be moved after the round ends.",
      },
    ]);
    expect(claimStore.rejectClaim).toHaveBeenCalledOnce();
    expect(claimStore.debitFaabInTransaction).not.toHaveBeenCalled();
    expect(tx.leagueRosterPlayer.deleteMany).not.toHaveBeenCalled();
  });

  it('fails a claim whose drop player has started his game this round, without debit or roster change', async () => {
    moveLock.findPlayersLockedForMove.mockImplementation(async ({ playerIds }) =>
      playerIds.includes('old-player')
        ? { ok: true, lockedPlayers: [{ playerId: 'old-player', name: 'Old Player' }] }
        : { ok: true, lockedPlayers: [], earlierRounds: [] }
    );
    const { db, tx } = createDbMock();
    const claimStore = createClaimStoreMock();
    const service = new WaiverProcessingService(db as never, claimStore);

    const result = await service.processClaims({
      leagueId: 'league-1',
      waiverSettings: { system: 'FAAB', faabBudget: 100 },
      claims: [claim({ dropPlayerId: 'old-player', bidAmount: 12 })],
    });

    expect(result.results).toEqual([
      {
        id: 'claim-1',
        status: 'FAILED',
        reason: "Old Player's game has started; he can be moved after the round ends.",
      },
    ]);
    expect(claimStore.rejectClaim).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ id: 'claim-1' }),
      true,
      expect.any(String)
    );
    expect(claimStore.debitFaabInTransaction).not.toHaveBeenCalled();
    expect(tx.leagueRosterPlayer.deleteMany).not.toHaveBeenCalled();
    expect(tx.leagueRosterPlayer.create).not.toHaveBeenCalled();
  });

  it('leaves a claim pending and ends the run when match timing for its drop cannot be read', async () => {
    moveLock.findPlayersLockedForMove.mockResolvedValue({
      ok: false,
      error: 'Official AFL match timing is temporarily unavailable.',
    });
    const { db } = createDbMock();
    const claimStore = createClaimStoreMock();
    const service = new WaiverProcessingService(db as never, claimStore);

    await expect(
      service.processClaims({
        leagueId: 'league-1',
        waiverSettings: { system: 'PRIORITY' },
        claims: [claim({ dropPlayerId: 'old-player' })],
      })
    ).rejects.toThrow('Official AFL match timing is temporarily unavailable.');
    expect(claimStore.claimPending).not.toHaveBeenCalled();
  });

  it("keeps a claim pending, unsettled, while the claimed player's game has started this round", async () => {
    moveLock.findPlayersLockedForMove.mockImplementation(async ({ playerIds }) =>
      playerIds.includes('free-player')
        ? { ok: true, lockedPlayers: [{ playerId: 'free-player', name: 'Free Player' }] }
        : { ok: true, lockedPlayers: [], earlierRounds: [] }
    );
    const { db } = createDbMock();
    const claimStore = createClaimStoreMock();
    const service = new WaiverProcessingService(db as never, claimStore);

    const result = await service.processClaims({
      leagueId: 'league-1',
      waiverSettings: { system: 'PRIORITY' },
      claims: [claim({ playerId: 'free-player' })],
    });

    expect(result.results).toEqual([]);
    expect(claimStore.claimPending).not.toHaveBeenCalled();
    expect(claimStore.rejectClaim).not.toHaveBeenCalled();
  });

  it('rejects a claim when another alias for the logical player is already owned', async () => {
    const { db, tx } = createDbMock();
    tx.player.findMany.mockResolvedValue([
      {
        id: 'jack-ginnivan-hawthorn',
        name: 'Jack Ginnivan',
        club: 'Hawthorn',
        position: null,
      },
      {
        id: 'jack_ginnivan',
        name: 'Jack Ginnivan',
        club: 'Hawthorn',
        position: 'FWD',
      },
    ]);
    tx.leagueRosterPlayer.findFirst.mockResolvedValue({
      playerId: 'jack-ginnivan-hawthorn',
      memberId: 'member-2',
    });
    const claimStore = createClaimStoreMock();
    const service = new WaiverProcessingService(db as never, claimStore);

    const result = await service.processClaims({
      leagueId: 'league-1',
      waiverSettings: { system: 'PRIORITY' },
      claims: [claim({ playerId: 'jack_ginnivan' })],
    });

    expect(result.results).toEqual([
      { id: 'claim-1', status: 'FAILED', reason: 'Player already owned' },
    ]);
    expect(tx.leagueRosterPlayer.findFirst).toHaveBeenCalledWith({
      where: {
        leagueId: 'league-1',
        playerId: { in: ['jack_ginnivan', 'jack-ginnivan-hawthorn'] },
      },
      select: { playerId: true, memberId: true },
    });
    expect(tx.leagueRosterPlayer.create).not.toHaveBeenCalled();
  });

  it('sorts FAAB claims by bid, then waiver priority, then submission time', () => {
    const sorted = sortWaiverClaims(
      [
        claim({
          id: 'late-high-priority',
          userId: 'user-1',
          priority: 1,
          bidAmount: 10,
          createdAt: new Date('2026-06-23T10:03:00.000Z'),
        }),
        claim({
          id: 'higher-bid',
          userId: 'user-2',
          priority: 3,
          bidAmount: 12,
          createdAt: new Date('2026-06-23T10:02:00.000Z'),
        }),
        claim({
          id: 'early-same-bid',
          userId: 'user-3',
          priority: 1,
          bidAmount: 10,
          createdAt: new Date('2026-06-23T10:01:00.000Z'),
        }),
      ],
      { system: 'FAAB' }
    );

    expect(sorted.map((item) => item.id)).toEqual([
      'higher-bid',
      'early-same-bid',
      'late-high-priority',
    ]);
  });

  it('uses team waiver-order rank before a manager claim queue rank', () => {
    const highQueueRankLowWaiverRank = claim({
      id: 'first-queue-third-waiver',
      userId: 'user-1',
      priority: 1,
    }) as WaiverClaim & { waiverPriority: number };
    highQueueRankLowWaiverRank.waiverPriority = 3;

    const lowQueueRankHighWaiverRank = claim({
      id: 'second-queue-first-waiver',
      userId: 'user-2',
      priority: 2,
    }) as WaiverClaim & { waiverPriority: number };
    lowQueueRankHighWaiverRank.waiverPriority = 1;

    const sorted = sortWaiverClaims([highQueueRankLowWaiverRank, lowQueueRankHighWaiverRank], {
      system: 'PRIORITY',
    });

    expect(sorted.map((item) => item.id)).toEqual([
      'second-queue-first-waiver',
      'first-queue-third-waiver',
    ]);
  });

  it('moves the successful team to the bottom before choosing the next pending claim', async () => {
    const { db, tx } = createDbMock();
    tx.league.findUnique.mockResolvedValue({
      id: 'league-1',
      activeSeasonId: 'season-1',
      settings: { rosterSize: 10, benchSize: 0 },
    });
    tx.leagueRosterPlayer.count.mockResolvedValue(0);
    tx.player.findMany.mockResolvedValue([
      { id: 'player-1', name: 'Player One', club: 'Test Club', position: 'MID' },
      { id: 'player-2', name: 'Player Two', club: 'Test Club', position: 'FWD' },
      { id: 'player-3', name: 'Player Three', club: 'Test Club', position: 'DEF' },
    ]);
    const claimStore = createClaimStoreMock();
    const service = new WaiverProcessingService(db as never, claimStore);

    const userOneFirst = claim({
      id: 'user-1-first',
      userId: 'user-1',
      teamId: 'member-1',
      playerId: 'player-1',
      priority: 1,
    }) as WaiverClaim & { waiverPriority: number };
    userOneFirst.waiverPriority = 1;

    const userOneSecond = claim({
      id: 'user-1-second',
      userId: 'user-1',
      teamId: 'member-1',
      playerId: 'player-2',
      priority: 2,
    }) as WaiverClaim & { waiverPriority: number };
    userOneSecond.waiverPriority = 1;

    const userTwoFirst = claim({
      id: 'user-2-first',
      userId: 'user-2',
      teamId: 'member-2',
      playerId: 'player-3',
      priority: 1,
    }) as WaiverClaim & { waiverPriority: number };
    userTwoFirst.waiverPriority = 2;

    const result = await service.processClaims({
      leagueId: 'league-1',
      waiverSettings: { system: 'PRIORITY' },
      claims: [userOneFirst, userOneSecond, userTwoFirst],
    });

    expect(result.results.map((item) => item.id)).toEqual([
      'user-1-first',
      'user-2-first',
      'user-1-second',
    ]);
  });

  it('moves a successful claimant to the end of the rolling waiver order', () => {
    expect(
      buildAdvancedWaiverPriorityUpdates(
        [
          { userId: 'user-1', priority: 1 },
          { userId: 'user-2', priority: 2 },
          { userId: 'user-3', priority: 3 },
        ],
        'user-2'
      )
    ).toEqual([
      { userId: 'user-1', priority: 1 },
      { userId: 'user-3', priority: 2 },
      { userId: 'user-2', priority: 3 },
    ]);
  });

  describe('a pinned Bloodsucker (BR-15)', () => {
    const order = [
      { userId: 'sucker', priority: 1 },
      { userId: 'user-2', priority: 2 },
      { userId: 'user-3', priority: 3 },
      { userId: 'user-4', priority: 4 },
    ];

    it('stays at 1 when it wins a claim, and nobody else moves', () => {
      expect(buildAdvancedWaiverPriorityUpdates(order, 'sucker', 'sucker')).toEqual(order);
    });

    it('stays at 1 when another member wins, and the winner goes last among 2 and up', () => {
      expect(buildAdvancedWaiverPriorityUpdates(order, 'user-2', 'sucker')).toEqual([
        { userId: 'sucker', priority: 1 },
        { userId: 'user-3', priority: 2 },
        { userId: 'user-4', priority: 3 },
        { userId: 'user-2', priority: 4 },
      ]);
    });

    it('wins a second claim in the same run after winning its first', async () => {
      const { db, tx } = createDbMock();
      tx.league.findUnique.mockResolvedValue({
        id: 'league-1',
        activeSeasonId: 'season-1',
        settings: { rosterSize: 10, benchSize: 0 },
      });
      tx.leagueRosterPlayer.count.mockResolvedValue(0);
      tx.player.findMany.mockResolvedValue([
        { id: 'player-1', name: 'Player One', club: 'Test Club', position: 'MID' },
        { id: 'player-2', name: 'Player Two', club: 'Test Club', position: 'FWD' },
      ]);
      const service = new WaiverProcessingService(db as never, createClaimStoreMock());
      const suckerFirst = claim({
        id: 'sucker-first',
        userId: 'sucker',
        teamId: 'member-1',
        playerId: 'player-1',
        priority: 1,
        waiverPriority: 1,
      });
      const suckerSecond = claim({
        id: 'sucker-second',
        userId: 'sucker',
        teamId: 'member-1',
        playerId: 'player-2',
        priority: 2,
        waiverPriority: 1,
      });
      const rival = claim({
        id: 'rival',
        userId: 'user-2',
        teamId: 'member-2',
        playerId: 'player-2',
        priority: 1,
        waiverPriority: 2,
      });

      const result = await service.processClaims({
        leagueId: 'league-1',
        waiverSettings: { system: 'PRIORITY', pinnedUserId: 'sucker' },
        claims: [suckerFirst, suckerSecond, rival],
      });

      expect(result.results.map((item) => item.id)).toEqual([
        'sucker-first',
        'sucker-second',
        'rival',
      ]);
    });
  });
});

describe('PrismaWaiverClaimStore', () => {
  it('cancels a pending claim in Prisma without any external projection', async () => {
    const tx = { teamAction: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) } };
    const db = {
      $transaction: vi.fn(async (fn: (client: typeof tx) => Promise<void>) => fn(tx)),
    };
    const store = new PrismaWaiverClaimStore(db as never);

    await expect(
      store.cancelPendingClaim({
        leagueId: 'league-1',
        claimId: 'action-1',
        claim: { teamId: 'member-1' },
      } as never)
    ).resolves.toBeUndefined();
    expect(tx.teamAction.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'action-1', leagueId: 'league-1', status: 'PENDING' },
        data: expect.objectContaining({ status: 'CANCELLED' }),
      })
    );
  });

  it('loads pending canonical TeamAction waiver claims with Prisma waiver priority state', async () => {
    const createdAt = new Date('2026-06-23T10:00:00.000Z');
    const processingAt = new Date('2026-06-24T10:00:00.000Z');
    const db = {
      teamAction: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'action-1',
            leagueId: 'league-1',
            memberId: 'member-1',
            actionType: 'WAIVER_CLAIM',
            status: 'PENDING',
            details: {
              playerId: 'free-player',
              dropPlayerId: 'old-player',
              priority: 2,
              bidAmount: 7,
            },
            processingAt,
            createdAt,
          },
        ]),
      },
      leagueMember: {
        findMany: vi.fn().mockResolvedValue([{ id: 'member-1', userId: 'user-1' }]),
      },
      waiverPriority: {
        findMany: vi.fn().mockResolvedValue([
          {
            memberId: 'member-1',
            priority: 4,
            remainingFAAB: 93,
            pendingBidTotal: 7,
          },
        ]),
      },
    };
    const store = new PrismaWaiverClaimStore(db as never);

    const claims = await store.loadPendingClaims('league-1');

    expect(db.teamAction.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          leagueId: 'league-1',
          actionType: 'WAIVER_CLAIM',
          status: 'PENDING',
        }),
      })
    );
    expect(claims).toEqual([
      expect.objectContaining({
        id: 'action-1',
        leagueId: 'league-1',
        userId: 'user-1',
        teamId: 'member-1',
        playerId: 'free-player',
        dropPlayerId: 'old-player',
        priority: 2,
        waiverPriority: 4,
        bidAmount: 7,
        status: 'PENDING',
        createdAt,
      }),
    ]);
  });

  it('submits a canonical TeamAction claim and reserves pending FAAB without writing Firestore', async () => {
    const db = createSubmitDbMock();
    const store = new PrismaWaiverClaimStore(db as never);

    const result = await store.submitClaim({
      leagueId: 'league-1',
      userId: 'user-1',
      teamId: 'member-1',
      playerId: 'free-player',
      dropPlayerId: 'old-player',
      priority: 2,
      bidAmount: 7,
      waiverSettings: { system: 'FAAB', faabBudget: 100 },
    });

    expect(result.id).toBe('action-1');
    expect(db.teamAction.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          leagueId: 'league-1',
          seasonId: 'season-1',
          memberId: 'member-1',
          actionType: 'WAIVER_CLAIM',
          details: expect.objectContaining({ playerId: 'free-player' }),
        }),
      })
    );
    expect(db.waiverPriority.updateMany).toHaveBeenCalledWith({
      where: { leagueId: 'league-1', ...ACTIVE_SEASON, memberId: 'member-1' },
      data: { pendingBidTotal: { increment: 7 } },
    });
  });

  it('refuses a claim for a team whose member was removed from the league', async () => {
    const db = createSubmitDbMock();
    db.leagueMember.findFirst.mockResolvedValue({
      id: 'member-1',
      userId: 'user-1',
      isActive: false,
      status: 'REMOVED',
    });
    const store = new PrismaWaiverClaimStore(db as never);

    await expect(
      store.submitClaim({
        leagueId: 'league-1',
        userId: 'user-1',
        teamId: 'member-1',
        playerId: 'free-player',
        priority: 1,
        bidAmount: 7,
        waiverSettings: { system: 'FAAB', faabBudget: 100 },
      })
    ).rejects.toMatchObject({ code: 'TEAM_NOT_FOUND' });
    expect(db.teamAction.create).not.toHaveBeenCalled();
    expect(db.waiverPriority.updateMany).not.toHaveBeenCalled();
  });

  const SUBMIT = {
    leagueId: 'league-1',
    userId: 'user-1',
    teamId: 'member-1',
    playerId: 'free-player',
    priority: 1,
  };
  const FAAB_SETTINGS = { system: 'FAAB', faabBudget: 100 };

  it('locks the league first and refuses the claim when transactions have closed since', async () => {
    const db = createSubmitDbMock();
    db.draft.findFirst.mockResolvedValue(null);
    const store = new PrismaWaiverClaimStore(db as never);

    await expect(
      store.submitClaim({ ...SUBMIT, waiverSettings: { system: 'PRIORITY' } })
    ).rejects.toMatchObject({
      name: 'TransactionsClosedError',
      window: { code: 'DRAFT_NOT_COMPLETE' },
    });
    expect(db.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(
      db.draft.findFirst.mock.invocationCallOrder[0]!
    );
    expect(db.waiverPriority.createMany).not.toHaveBeenCalled();
    expect(db.teamAction.create).not.toHaveBeenCalled();
  });

  it('refuses a claim whose drop player is not on the caller roster', async () => {
    const db = createSubmitDbMock();
    const store = new PrismaWaiverClaimStore(db as never);

    await expect(
      store.submitClaim({
        ...SUBMIT,
        dropPlayerId: 'someone-elses-player',
        bidAmount: 7,
        waiverSettings: FAAB_SETTINGS,
      })
    ).rejects.toMatchObject({ code: 'DROP_NOT_ON_ROSTER' });
    // The drop must be on the caller's roster in this league, not anyone's.
    expect(db.leagueRosterPlayer.findFirst).toHaveBeenCalledWith({
      where: expect.objectContaining({ leagueId: 'league-1', memberId: 'member-1' }),
      select: { playerId: true },
    });
    expect(db.teamAction.create).not.toHaveBeenCalled();
    expect(db.waiverPriority.updateMany).not.toHaveBeenCalled();
  });

  it('refuses a claim with no drop when the roster and bench are full', async () => {
    const db = createSubmitDbMock();
    db.leagueRosterPlayer.count.mockResolvedValue(3);
    const store = new PrismaWaiverClaimStore(db as never);

    await expect(
      store.submitClaim({ ...SUBMIT, bidAmount: 7, waiverSettings: FAAB_SETTINGS })
    ).rejects.toMatchObject({ code: 'ROSTER_FULL' });
    expect(db.leagueRosterPlayer.count).toHaveBeenCalledWith({
      where: { leagueId: 'league-1', memberId: 'member-1' },
    });
    expect(db.teamAction.create).not.toHaveBeenCalled();
    expect(db.waiverPriority.updateMany).not.toHaveBeenCalled();
  });

  it('accepts a claim on a full roster and bench when it drops a rostered player', async () => {
    const db = createSubmitDbMock();
    db.leagueRosterPlayer.count.mockResolvedValue(3);
    const store = new PrismaWaiverClaimStore(db as never);

    await expect(
      store.submitClaim({
        ...SUBMIT,
        dropPlayerId: 'old-player',
        waiverSettings: { system: 'PRIORITY' },
      })
    ).resolves.toMatchObject({ id: 'action-1' });
    expect(db.teamAction.create).toHaveBeenCalledTimes(1);
  });

  it('refuses a second pending claim for the same player by the same member this season', async () => {
    const db = createSubmitDbMock();
    db.teamAction.findFirst.mockResolvedValue({ id: 'earlier-claim' });
    const store = new PrismaWaiverClaimStore(db as never);

    await expect(
      store.submitClaim({ ...SUBMIT, waiverSettings: { system: 'PRIORITY' } })
    ).rejects.toMatchObject({ code: 'DUPLICATE_CLAIM' });
    expect(db.teamAction.findFirst).toHaveBeenCalledWith({
      where: {
        leagueId: 'league-1',
        seasonId: 'season-1',
        memberId: 'member-1',
        actionType: 'WAIVER_CLAIM',
        status: 'PENDING',
        details: { path: ['playerId'], equals: 'free-player' },
      },
      select: { id: true },
    });
    expect(db.teamAction.create).not.toHaveBeenCalled();
  });

  it('checks for a duplicate only after locking the member priority row', async () => {
    const db = createSubmitDbMock();
    const store = new PrismaWaiverClaimStore(db as never);

    await store.submitClaim({ ...SUBMIT, waiverSettings: { system: 'PRIORITY' } });

    // A no-op update takes the row lock, so a racing duplicate waits and then sees this claim.
    expect(db.waiverPriority.updateMany).toHaveBeenCalledWith({
      where: { leagueId: 'league-1', ...ACTIVE_SEASON, memberId: 'member-1' },
      data: { pendingBidTotal: { increment: 0 } },
    });
    expect(db.waiverPriority.updateMany.mock.invocationCallOrder[0]).toBeLessThan(
      db.teamAction.findFirst.mock.invocationCallOrder[0]
    );
  });

  it.each([7.5, -1, Number.NaN])('refuses a bid of %s', async (bidAmount) => {
    const db = createSubmitDbMock();
    const store = new PrismaWaiverClaimStore(db as never);

    await expect(
      store.submitClaim({ ...SUBMIT, bidAmount, waiverSettings: FAAB_SETTINGS })
    ).rejects.toMatchObject({ code: 'INVALID_BID' });
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it('seeds missing canonical waiver priorities from reverse final draft pick order', async () => {
    const joinedAt = new Date('2026-06-01T00:00:00.000Z');
    const db = {
      ...openLeague(),
      league: {
        findUnique: vi.fn().mockResolvedValue({
          activeSeasonId: 'season-1',
          settings: { rosterSize: 2, benchSize: 1 },
        }),
      },
      leagueRosterPlayer: { count: vi.fn().mockResolvedValue(0) },
      leagueMember: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'member-2',
          userId: 'user-2',
          isActive: true,
          status: 'ACTIVE',
        }),
        findMany: vi.fn().mockResolvedValue([
          { id: 'member-1', userId: 'user-1', draftSlot: 1, joinedAt },
          { id: 'member-2', userId: 'user-2', draftSlot: 2, joinedAt },
        ]),
      },
      teamAction: {
        create: vi.fn().mockResolvedValue({ id: 'action-1' }),
        findFirst: vi.fn().mockResolvedValue(null),
        update: vi.fn().mockResolvedValue({ id: 'action-1' }),
      },
      waiverPriority: {
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        findMany: vi
          .fn()
          .mockResolvedValueOnce([])
          .mockResolvedValue([
            { memberId: 'member-2', priority: 1, remainingFAAB: null, pendingBidTotal: 0 },
            { memberId: 'member-1', priority: 2, remainingFAAB: null, pendingBidTotal: 0 },
          ]),
        createMany: vi.fn().mockResolvedValue({ count: 2 }),
      },
      pick: {
        groupBy: vi.fn().mockResolvedValue([
          { memberId: 'member-1', _max: { overall: 3 } },
          { memberId: 'member-2', _max: { overall: 4 } },
        ]),
      },
      $transaction: vi.fn((work: (client: unknown) => Promise<unknown>) => work(db)),
    };
    const store = new PrismaWaiverClaimStore(db as never);

    await store.submitClaim({
      leagueId: 'league-1',
      userId: 'user-2',
      teamId: 'member-2',
      playerId: 'free-player',
      priority: 1,
      waiverSettings: { system: 'PRIORITY' },
    });

    expect(db.waiverPriority.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          seasonId: 'season-1',
          memberId: 'member-2',
          priority: 1,
          remainingFAAB: null,
        }),
        expect.objectContaining({
          seasonId: 'season-1',
          memberId: 'member-1',
          priority: 2,
          remainingFAAB: null,
        }),
      ],
      skipDuplicates: true,
    });
  });

  it('takes a pending claim only once and rejects it inside the settling transaction', async () => {
    const tx = {
      teamAction: {
        updateMany: vi.fn().mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 }),
        findUniqueOrThrow: vi.fn().mockResolvedValue({
          details: { playerId: 'player-1', bidAmount: 7, submittedByUserId: 'user-1' },
        }),
        update: vi.fn().mockResolvedValue({ id: 'action-1' }),
      },
      waiverPriority: {
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
    };
    const store = new PrismaWaiverClaimStore({} as never);
    const pending = claim({ id: 'action-1', bidAmount: 7 });

    expect(await store.claimPending(tx as never, pending)).toEqual(expect.any(Date));
    expect(await store.claimPending(tx as never, pending)).toBeNull();
    expect(tx.teamAction.updateMany).toHaveBeenCalledWith({
      where: { id: 'action-1', ...ACTIVE_SEASON, status: 'PENDING' },
      data: { status: 'PROCESSED', processedAt: expect.any(Date) },
    });

    await store.rejectClaim(tx as never, pending, true, 'Player already owned');

    expect(tx.waiverPriority.updateMany).toHaveBeenCalledWith({
      where: {
        leagueId: 'league-1',
        ...ACTIVE_SEASON,
        memberId: 'member-1',
        pendingBidTotal: { gte: 7 },
      },
      data: { pendingBidTotal: { decrement: 7 } },
    });
    expect(tx.teamAction.update).toHaveBeenCalledWith({
      where: { id: 'action-1' },
      data: {
        status: 'REJECTED',
        details: {
          playerId: 'player-1',
          bidAmount: 7,
          submittedByUserId: 'user-1',
          failureReason: 'Player already owned',
        },
      },
    });
  });

  it('refuses to cancel a claim settled after the route read it, and releases no FAAB', async () => {
    const db = {
      teamAction: {
        updateMany: vi.fn().mockResolvedValue({ count: 0 }),
      },
      waiverPriority: {
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      $transaction: vi.fn((work: (client: unknown) => Promise<unknown>) => work(db)),
    };
    const store = new PrismaWaiverClaimStore(db as never);

    await expect(
      store.cancelPendingClaim({
        leagueId: 'league-1',
        claimId: 'action-1',
        claim: claim({ id: 'action-1', bidAmount: 7 }),
      })
    ).rejects.toMatchObject({ code: 'CLAIM_NOT_PENDING' });

    expect(db.waiverPriority.updateMany).not.toHaveBeenCalled();
  });

  it('cancels canonical pending claims and releases reserved FAAB in Prisma', async () => {
    const db = {
      teamAction: {
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      waiverPriority: {
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      $transaction: vi.fn((work: (client: unknown) => Promise<unknown>) => work(db)),
    };
    const store = new PrismaWaiverClaimStore(db as never);

    await store.cancelPendingClaim({
      leagueId: 'league-1',
      claimId: 'action-1',
      claim: claim({ id: 'action-1', bidAmount: 7 }),
    });

    expect(db.teamAction.updateMany).toHaveBeenCalledWith({
      where: { id: 'action-1', leagueId: 'league-1', status: 'PENDING' },
      data: expect.objectContaining({
        status: 'CANCELLED',
        processedAt: expect.any(Date),
      }),
    });
    expect(db.waiverPriority.updateMany).toHaveBeenCalledWith({
      where: {
        leagueId: 'league-1',
        ...ACTIVE_SEASON,
        memberId: 'member-1',
        pendingBidTotal: { gte: 7 },
      },
      data: { pendingBidTotal: { decrement: 7 } },
    });
  });
});
