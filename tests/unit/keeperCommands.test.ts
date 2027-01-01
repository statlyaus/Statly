// cspell:words Boak Bontempelli Daicos
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const mockPrisma = vi.hoisted(() => ({
  $transaction: vi.fn(),
  league: { findUnique: vi.fn() },
  leaguePriorRosterPlayer: { findMany: vi.fn(), deleteMany: vi.fn(), createMany: vi.fn() },
  leagueKeeper: { findMany: vi.fn(), deleteMany: vi.fn(), createMany: vi.fn() },
  leagueCompetitionAudit: { create: vi.fn() },
  player: { findMany: vi.fn() },
}));

const mockLockLeagueRowOrBusy = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
const mockGetCategoryRankings = vi.hoisted(() => vi.fn());

vi.mock('@/lib/prisma', () => ({ prisma: mockPrisma }));
vi.mock('@/server/leagues/leagueRowLock', () => ({
  INTERACTIVE_LEAGUE_LOCK: { waitMs: 5000, transaction: { timeout: 10000 } },
  lockLeagueRowOrBusy: (...args: unknown[]) => mockLockLeagueRowOrBusy(...args),
  LeagueBusyError: class LeagueBusyError extends Error {
    status = 409;
    code = 'LEAGUE_BUSY';
  },
}));
vi.mock('@/server/players/currentStatsSeason', () => ({
  resolveCurrentStatsSeason: vi.fn().mockResolvedValue(2026),
}));
vi.mock('@/server/rankings/getCategoryRankings', () => ({
  getCategoryRankings: (...args: unknown[]) => mockGetCategoryRankings(...args),
}));

import {
  getLeagueKeepers,
  importPriorRosters,
  KeeperCommandError,
} from '@/server/leagues/keeperCommands';
import { REAL_DATA_NINE_CATEGORY_PRESET } from '@/types/fantasyCategories';

function makeLeagueFixture(overrides: Record<string, unknown> = {}) {
  return {
    id: 'l1',
    ownerId: 'owner-1',
    activeSeasonId: 'season-1',
    categoriesJson: [...REAL_DATA_NINE_CATEGORY_PRESET],
    settings: {
      keeperCount: 2,
      keeperLockAt: null,
      timeZone: 'Australia/Melbourne',
      positionLimitsJson: null,
      leagueFormat: 'STANDARD',
      bloodsuckerMemberId: null,
      categoryDirectionsJson: null,
    },
    members: [
      {
        id: 'm1',
        userId: 'owner-1',
        teamName: 'Daicos & Chill',
        draftSlot: 1,
        isActive: true,
        status: 'ACTIVE',
        isCoCommissioner: false,
      },
      {
        id: 'm2',
        userId: 'coach-2',
        teamName: 'Bontempelli FC',
        draftSlot: 2,
        isActive: true,
        status: 'ACTIVE',
        isCoCommissioner: false,
      },
    ],
    migrationSlots: [{ id: 'slot-1', teamName: 'Spoon Collectors', status: 'UNCLAIMED' }],
    drafts: [
      {
        id: 'd1',
        status: 'SCHEDULED',
        startedAt: null,
        lobbyStatus: 'CLOSED',
        _count: { picks: 0 },
      },
    ],
    ...overrides,
  };
}

describe('keeperCommands prior-roster import & pool', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.$transaction.mockImplementation(async (cb: (tx: typeof mockPrisma) => unknown) =>
      cb(mockPrisma)
    );
    mockPrisma.leaguePriorRosterPlayer.findMany.mockResolvedValue([]);
    mockPrisma.leaguePriorRosterPlayer.deleteMany.mockResolvedValue({ count: 0 });
    mockPrisma.leaguePriorRosterPlayer.createMany.mockResolvedValue({ count: 0 });
    mockPrisma.leagueKeeper.findMany.mockResolvedValue([]);
    mockPrisma.leagueKeeper.deleteMany.mockResolvedValue({ count: 0 });
    mockPrisma.leagueKeeper.createMany.mockResolvedValue({ count: 0 });
    mockPrisma.leagueCompetitionAudit.create.mockResolvedValue({});
  });

  it('includes playerPool with 9-cat Z-scores and unclaimedSlotNames only for pre-draft commissioners', async () => {
    mockPrisma.league.findUnique.mockResolvedValue(makeLeagueFixture());
    mockPrisma.player.findMany.mockResolvedValue([
      { id: 'p1', name: 'Nick Daicos', club: 'Collingwood', position: 'DEF/MID', active: true },
      { id: 'p2', name: 'Travis Boak', club: 'Port Adelaide', position: 'MID', active: false },
    ]);
    mockGetCategoryRankings.mockResolvedValue({
      players: [
        {
          playerId: 'p1',
          categories: {
            metresGained: { perGame: 540, zScore: 1.85 },
            scoreInvolvements: { perGame: 7.4, zScore: 1.35 },
          },
        },
      ],
    });

    const managerView = await getLeagueKeepers({
      leagueId: 'l1',
      userId: 'owner-1',
      includePool: true,
    });
    expect(managerView.unclaimedSlotNames).toEqual(['Spoon Collectors']);
    expect(managerView.playerPool).toEqual([
      {
        id: 'p1',
        name: 'Nick Daicos',
        club: 'Collingwood',
        position: 'DEF/MID',
        active: true,
        categoryZScores: { metresGained: 1.85, scoreInvolvements: 1.35 },
      },
      {
        id: 'p2',
        name: 'Travis Boak',
        club: 'Port Adelaide',
        position: 'MID',
        active: false,
      },
    ]);

    // Non-commissioner must not receive playerPool even if includePool is requested
    const regularMemberView = await getLeagueKeepers({
      leagueId: 'l1',
      userId: 'coach-2',
      includePool: true,
    });
    expect(regularMemberView.playerPool).toBeUndefined();
  });

  it('imports Year-1 prior rosters (and optional keepers) for commissioners while rejecting non-commissioners, retired players, and cross-team duplicates', async () => {
    mockPrisma.league.findUnique.mockResolvedValue(makeLeagueFixture());

    // 1. Non-commissioner rejected with 403 FORBIDDEN
    await expect(
      importPriorRosters({
        leagueId: 'l1',
        userId: 'coach-2',
        rosters: [{ memberId: 'm2', playerIds: ['p1'] }],
      })
    ).rejects.toMatchObject({
      code: 'FORBIDDEN',
      status: 403,
    } satisfies Partial<KeeperCommandError>);

    // 2. Duplicate player across submitted teams rejected with 400 INVALID_KEEPERS
    await expect(
      importPriorRosters({
        leagueId: 'l1',
        userId: 'owner-1',
        rosters: [
          { memberId: 'm1', playerIds: ['p1'] },
          { memberId: 'm2', playerIds: ['p1'] },
        ],
      })
    ).rejects.toMatchObject({
      code: 'INVALID_KEEPERS',
      status: 400,
    } satisfies Partial<KeeperCommandError>);

    // 3. Retired / inactive player rejected with 400 INVALID_KEEPERS
    mockPrisma.player.findMany.mockResolvedValueOnce([
      { id: 'p2', name: 'Travis Boak', position: 'MID', active: false },
    ]);
    await expect(
      importPriorRosters({
        leagueId: 'l1',
        userId: 'owner-1',
        rosters: [{ memberId: 'm1', playerIds: ['p2'] }],
      })
    ).rejects.toMatchObject({
      code: 'INVALID_KEEPERS',
      status: 400,
    } satisfies Partial<KeeperCommandError>);

    // 4. Valid Year-1 import with applyAsKeepers: true seeds LeaguePriorRosterPlayer (sourceSeasonId = seasonId) and LeagueKeeper
    mockPrisma.player.findMany.mockResolvedValueOnce([
      { id: 'p1', name: 'Nick Daicos', position: 'DEF/MID', active: true },
      { id: 'p3', name: 'Marcus Bontempelli', position: 'MID', active: true },
    ]);

    await importPriorRosters({
      leagueId: 'l1',
      userId: 'owner-1',
      applyAsKeepers: true,
      rosters: [
        { memberId: 'm1', playerIds: ['p1'] },
        { memberId: 'm2', playerIds: ['p3'] },
      ],
    });

    expect(mockPrisma.leaguePriorRosterPlayer.createMany).toHaveBeenCalledWith({
      data: [
        {
          leagueId: 'l1',
          seasonId: 'season-1',
          sourceSeasonId: 'season-1',
          memberId: 'm1',
          playerId: 'p1',
        },
        {
          leagueId: 'l1',
          seasonId: 'season-1',
          sourceSeasonId: 'season-1',
          memberId: 'm2',
          playerId: 'p3',
        },
      ],
    });
    expect(mockPrisma.leagueKeeper.createMany).toHaveBeenCalledWith({
      data: [
        { leagueId: 'l1', seasonId: 'season-1', memberId: 'm1', playerId: 'p1' },
        { leagueId: 'l1', seasonId: 'season-1', memberId: 'm2', playerId: 'p3' },
      ],
    });
    expect(mockPrisma.leagueCompetitionAudit.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        leagueId: 'l1',
        eventType: 'LEAGUE_FORMAT_CHANGED',
        payloadJson: expect.objectContaining({
          reason: 'PRIOR_ROSTERS_IMPORTED',
          applyAsKeepers: true,
        }),
      }),
    });

    // Only the imported players leave a departed team's squad; the rest waits for its next coach.
    expect(mockPrisma.leaguePriorRosterPlayer.deleteMany).toHaveBeenCalledWith({
      where: {
        leagueId: 'l1',
        seasonId: 'season-1',
        memberId: { notIn: ['m1', 'm2'] },
        playerId: { in: ['p1', 'p3'] },
      },
    });
  });

  it('stages prior-roster players onto unclaimed Ghost Teams, exposes them in getLeagueKeepers, and enforces uniqueness across joined and unclaimed teams', async () => {
    mockPrisma.league.findUnique.mockResolvedValue(makeLeagueFixture());
    mockPrisma.leaguePriorRosterPlayer.findMany.mockResolvedValueOnce([
      {
        memberId: null,
        migrationSlotId: 'slot-1',
        player: { id: 'p1', name: 'Nick Daicos', position: 'DEF/MID', club: 'Collingwood' },
      },
    ]);

    const managerView = await getLeagueKeepers({
      leagueId: 'l1',
      userId: 'owner-1',
    });
    expect(managerView.hasPriorSeasonRoster).toBe(true);
    expect(managerView.unclaimedSlots).toEqual([
      {
        migrationSlotId: 'slot-1',
        teamName: 'Spoon Collectors',
        eligibleCount: 1,
        eligiblePlayers: [
          { playerId: 'p1', name: 'Nick Daicos', position: 'DEF/MID', club: 'Collingwood' },
        ],
      },
    ]);

    // Non-commissioner sees count but not commissioner-only eligiblePlayers on unclaimed Ghost Team
    mockPrisma.leaguePriorRosterPlayer.findMany.mockResolvedValueOnce([
      {
        memberId: null,
        migrationSlotId: 'slot-1',
        player: { id: 'p1', name: 'Nick Daicos', position: 'DEF/MID', club: 'Collingwood' },
      },
    ]);
    const coachView = await getLeagueKeepers({
      leagueId: 'l1',
      userId: 'coach-2',
    });
    expect(coachView.unclaimedSlots).toEqual([
      {
        migrationSlotId: 'slot-1',
        teamName: 'Spoon Collectors',
        eligibleCount: 1,
      },
    ]);

    // Duplicate player between a joined team and an unclaimed Ghost Team is rejected
    await expect(
      importPriorRosters({
        leagueId: 'l1',
        userId: 'owner-1',
        rosters: [
          { memberId: 'm1', playerIds: ['p1'] },
          { migrationSlotId: 'slot-1', playerIds: ['p1'] },
        ],
      })
    ).rejects.toMatchObject({
      code: 'INVALID_KEEPERS',
      status: 400,
    } satisfies Partial<KeeperCommandError>);

    // Unknown or already-claimed migrationSlotId is rejected
    await expect(
      importPriorRosters({
        leagueId: 'l1',
        userId: 'owner-1',
        rosters: [{ migrationSlotId: 'slot-missing', playerIds: ['p1'] }],
      })
    ).rejects.toMatchObject({
      code: 'INVALID_KEEPERS',
      status: 400,
    } satisfies Partial<KeeperCommandError>);

    // Conflict against an untouched unclaimed Ghost Team is rejected
    mockPrisma.player.findMany.mockResolvedValueOnce([
      { id: 'p1', name: 'Nick Daicos', position: 'DEF/MID', active: true },
    ]);
    mockPrisma.leaguePriorRosterPlayer.findMany.mockResolvedValueOnce([
      {
        playerId: 'p1',
        member: null,
        migrationSlot: { teamName: 'Spoon Collectors' },
      },
    ]);
    await expect(
      importPriorRosters({
        leagueId: 'l1',
        userId: 'owner-1',
        rosters: [{ memberId: 'm1', playerIds: ['p1'] }],
      })
    ).rejects.toMatchObject({
      code: 'INVALID_KEEPERS',
      status: 400,
      message: 'Nick Daicos is already on Spoon Collectors’s prior-season roster.',
    } satisfies Partial<KeeperCommandError>);

    // Valid mixed import stages Ghost Team rows with migrationSlotId and only writes LeagueKeeper for joined members
    mockPrisma.player.findMany.mockResolvedValueOnce([
      { id: 'p1', name: 'Nick Daicos', position: 'DEF/MID', active: true },
      { id: 'p3', name: 'Marcus Bontempelli', position: 'MID', active: true },
    ]);

    await importPriorRosters({
      leagueId: 'l1',
      userId: 'owner-1',
      applyAsKeepers: true,
      rosters: [
        { memberId: 'm1', playerIds: ['p1'] },
        { migrationSlotId: 'slot-1', playerIds: ['p3'] },
      ],
    });

    expect(mockPrisma.leaguePriorRosterPlayer.createMany).toHaveBeenCalledWith({
      data: [
        {
          leagueId: 'l1',
          seasonId: 'season-1',
          sourceSeasonId: 'season-1',
          memberId: 'm1',
          playerId: 'p1',
        },
        {
          leagueId: 'l1',
          seasonId: 'season-1',
          sourceSeasonId: 'season-1',
          migrationSlotId: 'slot-1',
          playerId: 'p3',
        },
      ],
    });
    expect(mockPrisma.leagueKeeper.createMany).toHaveBeenCalledWith({
      data: [{ leagueId: 'l1', seasonId: 'season-1', memberId: 'm1', playerId: 'p1' }],
    });
  });
});
