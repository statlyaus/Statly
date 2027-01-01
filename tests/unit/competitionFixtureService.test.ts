import { beforeEach, describe, expect, it, vi } from 'vitest';

const txMocks = vi.hoisted(() => ({
  $queryRaw: vi.fn().mockResolvedValue([]),
  league: { findUnique: vi.fn() },
  leagueMember: { count: vi.fn(), findMany: vi.fn() },
  leagueCompetitionRound: { findFirst: vi.fn() },
  leagueMatchup: {
    findFirst: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
  leagueMatchupScore: { deleteMany: vi.fn(), findMany: vi.fn() },
  leagueMatchupPlayerScore: { deleteMany: vi.fn() },
  leagueLineup: { deleteMany: vi.fn() },
  leagueStanding: { deleteMany: vi.fn(), createMany: vi.fn() },
  leagueCompetitionAudit: { create: vi.fn() },
}));

const prismaMocks = vi.hoisted(() => ({
  $transaction: vi.fn((work: (tx: typeof txMocks) => Promise<unknown>) => work(txMocks)),
}));

vi.mock('@/server/etl/etlRoundData', () => ({ getRoundMatches: vi.fn() }));
vi.mock('@/lib/logger', () => ({ logger: { warn: vi.fn() } }));
vi.mock('@/lib/prisma', () => ({ prisma: prismaMocks }));

import {
  deleteCompetitionFixture,
  saveCompetitionFixture,
} from '@/server/leagues/competitionService';

describe('competition fixture mutations', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prismaMocks.$transaction.mockImplementation((work) => work(txMocks));
    txMocks.league.findUnique.mockResolvedValue({
      activeSeasonId: 'season-1',
      settings: { competitionRulesVersion: 2, scoringMode: 'H2H_EACH_CATEGORY' },
    });
    txMocks.leagueCompetitionRound.findFirst.mockResolvedValue({
      id: 'competition-round-1',
      phase: 'REGULAR',
      status: 'SCHEDULED',
      startsAt: new Date('2026-04-02T09:00:00.000Z'),
      endsAt: new Date('2026-04-05T09:00:00.000Z'),
    });
    txMocks.leagueMember.count.mockResolvedValue(2);
    txMocks.leagueMember.findMany.mockResolvedValue([{ id: 'member-1' }, { id: 'member-2' }]);
    txMocks.leagueMatchup.findFirst.mockResolvedValue(null);
    txMocks.leagueMatchup.create.mockResolvedValue({
      id: 'fixture-1',
      round: 1,
      homeMemberId: 'member-1',
      awayMemberId: 'member-2',
      byeMemberId: null,
    });
    txMocks.leagueMatchup.update.mockResolvedValue({
      id: 'fixture-1',
      round: 1,
      homeMemberId: 'member-1',
      awayMemberId: 'member-2',
      byeMemberId: null,
    });
    txMocks.leagueMatchupScore.deleteMany.mockResolvedValue({ count: 1 });
    txMocks.leagueMatchupScore.findMany.mockResolvedValue([]);
    txMocks.leagueMatchupPlayerScore.deleteMany.mockResolvedValue({ count: 3 });
    txMocks.leagueLineup.deleteMany.mockResolvedValue({ count: 2 });
    txMocks.leagueStanding.deleteMany.mockResolvedValue({ count: 4 });
    txMocks.leagueStanding.createMany.mockResolvedValue({ count: 2 });
    txMocks.leagueMatchup.delete.mockResolvedValue({});
    txMocks.leagueCompetitionAudit.create.mockResolvedValue({});
  });

  it('creates a manual fixture without deleting prepared lineups or standings', async () => {
    const result = await saveCompetitionFixture({
      leagueId: 'league-1',
      round: 1,
      actorMemberId: 'commissioner-1',
      fixture: { homeMemberId: 'member-1', awayMemberId: 'member-2' },
    });

    expect(result).toEqual({
      ok: true,
      fixture: {
        id: 'fixture-1',
        round: 1,
        homeMemberId: 'member-1',
        awayMemberId: 'member-2',
        byeMemberId: null,
      },
    });
    expect(txMocks.leagueMatchup.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        leagueId: 'league-1',
        fixtureVersion: 2,
        competitionRoundId: 'competition-round-1',
        round: 1,
        homeMemberId: 'member-1',
        awayMemberId: 'member-2',
      }),
    });
    expect(txMocks.leagueLineup.deleteMany).not.toHaveBeenCalled();
    expect(txMocks.leagueStanding.deleteMany).not.toHaveBeenCalled();
    expect(txMocks.leagueCompetitionAudit.create).toHaveBeenCalledOnce();
  });

  it("removes an edited fixture's No Losers per-player rows with its scores", async () => {
    txMocks.leagueMatchup.findFirst
      .mockResolvedValueOnce({ id: 'fixture-1', bracketKey: null })
      .mockResolvedValue(null);

    const result = await saveCompetitionFixture({
      leagueId: 'league-1',
      round: 1,
      actorMemberId: 'commissioner-1',
      fixture: { matchupId: 'fixture-1', homeMemberId: 'member-2', awayMemberId: 'member-1' },
    });

    expect(result).toMatchObject({ ok: true });
    expect(txMocks.leagueMatchupScore.deleteMany).toHaveBeenCalledWith({
      where: { matchupId: 'fixture-1' },
    });
    expect(txMocks.leagueMatchupPlayerScore.deleteMany).toHaveBeenCalledWith({
      where: { matchupId: 'fixture-1' },
    });
  });

  it('rejects a team that already has a fixture in the round', async () => {
    txMocks.leagueMatchup.findFirst.mockResolvedValue({
      homeMember: { teamName: 'Alpha FC' },
      awayMember: { teamName: 'Gamma FC' },
      byeMember: null,
    });

    const result = await saveCompetitionFixture({
      leagueId: 'league-1',
      round: 1,
      actorMemberId: 'commissioner-1',
      fixture: { homeMemberId: 'member-1', awayMemberId: 'member-2' },
    });

    expect(result).toEqual({
      ok: false,
      error: 'Alpha FC v Gamma FC is already set for Round 1.',
    });
    expect(txMocks.leagueMatchup.create).not.toHaveBeenCalled();
  });

  it('requires finals changes to target a published bracket fixture', async () => {
    txMocks.leagueCompetitionRound.findFirst.mockResolvedValue({
      id: 'competition-round-finals',
      phase: 'FINALS',
      status: 'SCHEDULED',
      startsAt: new Date('2026-09-03T09:00:00.000Z'),
      endsAt: new Date('2026-09-06T09:00:00.000Z'),
    });

    const result = await saveCompetitionFixture({
      leagueId: 'league-1',
      round: 12,
      actorMemberId: 'commissioner-1',
      fixture: { homeMemberId: 'member-1', awayMemberId: 'member-2' },
    });

    expect(result).toEqual({
      ok: false,
      error: 'Finals fixtures must use the published bracket slots.',
    });
    expect(txMocks.leagueMatchup.create).not.toHaveBeenCalled();
  });

  it('deletes an editable fixture and rebuilds standings after removing scores', async () => {
    txMocks.leagueMatchup.findFirst.mockResolvedValue({
      id: 'fixture-1',
      homeMemberId: 'member-1',
      awayMemberId: 'member-2',
      byeMemberId: null,
      competitionRound: { status: 'SCHEDULED' },
    });

    const result = await deleteCompetitionFixture({
      leagueId: 'league-1',
      round: 1,
      actorMemberId: 'commissioner-1',
      matchupId: 'fixture-1',
    });

    expect(result).toEqual({ ok: true });
    expect(txMocks.leagueMatchupScore.deleteMany).toHaveBeenCalledWith({
      where: { matchupId: 'fixture-1' },
    });
    expect(txMocks.leagueMatchup.delete).toHaveBeenCalledWith({ where: { id: 'fixture-1' } });
    // Only the active season's ladder is rebuilt, from that season's final scores.
    expect(txMocks.leagueMatchupScore.findMany).toHaveBeenCalledWith({
      where: expect.objectContaining({ leagueId: 'league-1', seasonId: 'season-1' }),
    });
    expect(txMocks.leagueStanding.deleteMany).toHaveBeenCalledWith({
      where: { leagueId: 'league-1', seasonId: 'season-1' },
    });
    expect(txMocks.leagueStanding.createMany).toHaveBeenCalledOnce();
    expect(txMocks.leagueCompetitionAudit.create).toHaveBeenCalledOnce();
  });

  it('preserves finals bracket placeholders during fixture deletion', async () => {
    txMocks.leagueMatchup.findFirst.mockResolvedValue({
      id: 'fixture-finals',
      bracketKey: 'GF',
      homeMemberId: null,
      awayMemberId: null,
      byeMemberId: null,
      competitionRound: { status: 'SCHEDULED' },
    });

    const result = await deleteCompetitionFixture({
      leagueId: 'league-1',
      round: 14,
      actorMemberId: 'commissioner-1',
      matchupId: 'fixture-finals',
    });

    expect(result).toEqual({
      ok: false,
      error: 'Finals bracket fixtures cannot be deleted. Edit the participants instead.',
    });
    expect(txMocks.leagueMatchup.delete).not.toHaveBeenCalled();
  });
});
