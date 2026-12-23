import { beforeEach, describe, expect, it, vi } from 'vitest';

const txMocks = vi.hoisted(() => ({
  leagueMatchup: { updateMany: vi.fn() },
  leagueCompetitionAudit: { create: vi.fn() },
}));

const prismaMocks = vi.hoisted(() => ({
  leagueMatchup: { findMany: vi.fn() },
  leagueCompetitionAudit: { findFirst: vi.fn() },
  $transaction: vi.fn((work: (tx: typeof txMocks) => Promise<unknown>) => work(txMocks)),
}));

const loggerMocks = vi.hoisted(() => ({ warn: vi.fn(), error: vi.fn() }));
vi.mock('@/lib/logger', () => ({ logger: loggerMocks }));
vi.mock('@/lib/prisma', () => ({ prisma: prismaMocks }));

import { synchronizeFinalsFixtures } from '@/server/leagues/finalsService';

describe('synchronizeFinalsFixtures', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prismaMocks.$transaction.mockImplementation((work) => work(txMocks));
    txMocks.leagueMatchup.updateMany.mockResolvedValue({ count: 1 });
    txMocks.leagueCompetitionAudit.create.mockResolvedValue({});
    prismaMocks.leagueCompetitionAudit.findFirst.mockResolvedValue(null);
  });

  it('seeds empty opening finals fixtures from regular-season order', async () => {
    prismaMocks.leagueMatchup.findMany.mockResolvedValue([
      {
        id: 'semi-1',
        bracketKey: 'SF_1_V_4',
        status: 'SCHEDULED',
        homeMemberId: null,
        awayMemberId: null,
        homeCategoryWins: 0,
        awayCategoryWins: 0,
      },
      {
        id: 'semi-2',
        bracketKey: 'SF_2_V_3',
        status: 'SCHEDULED',
        homeMemberId: null,
        awayMemberId: null,
        homeCategoryWins: 0,
        awayCategoryWins: 0,
      },
      {
        id: 'grand-final',
        bracketKey: 'GF',
        status: 'SCHEDULED',
        homeMemberId: null,
        awayMemberId: null,
        homeCategoryWins: 0,
        awayCategoryWins: 0,
      },
    ]);

    await expect(
      synchronizeFinalsFixtures({
        leagueId: 'league-1',
        seasonId: 'season-1',
        fixtureVersion: 2,
        finalsTeams: 4,
        rankSeeds: () => Promise.resolve(['team-1', 'team-2', 'team-3', 'team-4']),
      })
    ).resolves.toEqual({ updated: 2 });
    // Only this season's finals: the version alone can still name last season's fixture.
    expect(prismaMocks.leagueMatchup.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          leagueId: 'league-1',
          fixtureVersion: 2,
          OR: expect.arrayContaining([{ competitionRound: { seasonId: 'season-1' } }]),
        }),
      })
    );
    expect(txMocks.leagueMatchup.updateMany).toHaveBeenNthCalledWith(1, {
      where: {
        id: 'semi-1',
        status: 'SCHEDULED',
        homeMemberId: null,
        awayMemberId: null,
      },
      data: { homeMemberId: 'team-1', awayMemberId: 'team-4' },
    });
    expect(txMocks.leagueMatchup.updateMany).toHaveBeenNthCalledWith(2, {
      where: {
        id: 'semi-2',
        status: 'SCHEDULED',
        homeMemberId: null,
        awayMemberId: null,
      },
      data: { homeMemberId: 'team-2', awayMemberId: 'team-3' },
    });
    expect(txMocks.leagueCompetitionAudit.create).toHaveBeenCalledOnce();
    expect(txMocks.leagueCompetitionAudit.create.mock.calls[0][0]).toMatchObject({
      data: { payloadJson: { seeds: ['team-1', 'team-2', 'team-3', 'team-4'] } },
    });
  });

  it('does not overwrite an assigned or finalized fixture', async () => {
    prismaMocks.leagueMatchup.findMany.mockResolvedValue([
      {
        id: 'semi-1',
        bracketKey: 'SF_1_V_4',
        status: 'FINAL',
        homeMemberId: 'team-1',
        awayMemberId: 'team-4',
        homeCategoryWins: 5,
        awayCategoryWins: 4,
      },
      {
        id: 'semi-2',
        bracketKey: 'SF_2_V_3',
        status: 'SCHEDULED',
        homeMemberId: 'team-2',
        awayMemberId: 'team-3',
        homeCategoryWins: 0,
        awayCategoryWins: 0,
      },
      {
        id: 'grand-final',
        bracketKey: 'GF',
        status: 'SCHEDULED',
        homeMemberId: null,
        awayMemberId: null,
        homeCategoryWins: 0,
        awayCategoryWins: 0,
      },
    ]);

    const result = await synchronizeFinalsFixtures({
      leagueId: 'league-1',
      seasonId: 'season-1',
      fixtureVersion: 2,
      finalsTeams: 4,
      rankSeeds: () => Promise.resolve(['team-1', 'team-2', 'team-3', 'team-4']),
    });

    expect(result).toEqual({ updated: 0 });
    expect(txMocks.leagueMatchup.updateMany).not.toHaveBeenCalled();
    expect(txMocks.leagueCompetitionAudit.create).not.toHaveBeenCalled();
  });

  describe('without the right seeds', () => {
    const openingFinal = {
      id: 'semi-1',
      bracketKey: 'SF_1_V_4',
      status: 'SCHEDULED',
      homeMemberId: null,
      awayMemberId: null,
      homeCategoryWins: 0,
      awayCategoryWins: 0,
    };
    const synchronize = (rankSeeds: () => Promise<string[] | null>) =>
      synchronizeFinalsFixtures({
        leagueId: 'league-1',
        seasonId: 'season-1',
        fixtureVersion: 2,
        finalsTeams: 4,
        rankSeeds,
      });

    beforeEach(() => prismaMocks.leagueMatchup.findMany.mockResolvedValue([openingFinal]));

    it('reports a league with too few teams instead of stopping silently', async () => {
      await expect(synchronize(() => Promise.resolve(['team-1', 'team-2']))).resolves.toEqual({
        updated: 0,
      });

      expect(txMocks.leagueMatchup.updateMany).not.toHaveBeenCalled();
      expect(loggerMocks.error).toHaveBeenCalledWith(
        'Finals seeding failed: wrong number of seeds',
        {
          leagueId: 'league-1',
          seasonId: 'season-1',
          fixtureVersion: 2,
          finalsTeams: 4,
          seedMemberIds: ['team-1', 'team-2'],
          seedsWereFrozen: false,
        }
      );
    });

    it('waits quietly while the seeds cannot be fixed yet', async () => {
      await expect(synchronize(() => Promise.resolve(null))).resolves.toEqual({ updated: 0 });

      expect(txMocks.leagueMatchup.updateMany).not.toHaveBeenCalled();
      expect(loggerMocks.error).not.toHaveBeenCalled();
    });

    it('never ranks the ladder again once seeds are frozen', async () => {
      prismaMocks.leagueCompetitionAudit.findFirst.mockResolvedValue({
        payloadJson: { fixtureVersion: 2, seeds: ['team-1', 'team-2', 'team-3', 'team-4'] },
      });
      const rankSeeds = vi.fn();

      await expect(synchronize(rankSeeds)).resolves.toEqual({ updated: 1 });

      expect(rankSeeds).not.toHaveBeenCalled();
    });
  });
});
