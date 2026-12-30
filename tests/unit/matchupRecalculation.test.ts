import { beforeEach, describe, expect, it, vi } from 'vitest';

const etlMocks = vi.hoisted(() => ({
  getRoundPlayerStatsResult: vi.fn().mockResolvedValue({ ok: true, stats: [] }),
  getRoundMatchesResult: vi.fn().mockResolvedValue({ ok: true, matches: [] }),
}));

const prismaMocks = vi.hoisted(() => {
  const mocks = {
    $transaction: vi.fn(),
    $executeRaw: vi.fn(),
    league: { findUnique: vi.fn() },
    leagueCompetitionRound: { findFirst: vi.fn(), update: vi.fn(), count: vi.fn() },
    leagueMatchup: { findMany: vi.fn(), update: vi.fn() },
    leagueMatchupScore: { upsert: vi.fn(), findMany: vi.fn() },
    leagueStanding: { upsert: vi.fn() },
    leagueSettings: { updateMany: vi.fn().mockResolvedValue({ count: 0 }) },
    leagueLineup: { findMany: vi.fn() },
    leagueMember: { findMany: vi.fn() },
    leagueRosterPlayer: { findMany: vi.fn() },
    draft: { findFirst: vi.fn() },
  };
  // Interactive transactions run against the same mocks.
  mocks.$transaction.mockImplementation((work: (tx: typeof mocks) => unknown) => work(mocks));
  return mocks;
});
const carryForwardMock = vi.hoisted(() => vi.fn().mockResolvedValue(0));

vi.mock('@/server/etl/etlRoundData', () => etlMocks);
vi.mock('@/lib/prisma', () => ({ prisma: prismaMocks }));
vi.mock('@/server/leagues/defaultLineups', () => ({
  ensureDefaultLineups: carryForwardMock,
}));

import {
  recalculateLeagueRoundMatchups,
  resolveRecalculatedMatchupStatus,
} from '@/server/leagues/matchupReadModel';
import {
  currentFixtureMatchupWhere,
  currentFixtureRoundWhere,
} from '@/server/leagues/activeSeason';

function leagueWithFixtureVersion(competitionRulesVersion: number) {
  return {
    id: 'league-1',
    activeSeasonId: 'season-1',
    categoriesJson: ['goals'],
    settings: {
      scoringMode: 'H2H_EACH_CATEGORY',
      fixtureGenerationMode: 'AUTOMATIC',
      lineupSlotsJson: null,
      categoryDirectionsJson: null,
      competitionStatus: competitionRulesVersion === 0 ? 'SETUP' : 'PENDING',
      competitionRulesJson: null,
      competitionRulesVersion,
    },
  };
}

const FINAL_MATCH = {
  match_uid: 'afl-match-1',
  status: 'final',
  home_team: 'GWS',
  away_team: 'Geelong',
};

describe('recalculateLeagueRoundMatchups AFL round mapping', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prismaMocks.leagueMatchupScore.findMany.mockResolvedValue([]);
    prismaMocks.leagueCompetitionRound.count.mockResolvedValue(1);
    prismaMocks.leagueMatchup.findMany.mockResolvedValue([]);
    prismaMocks.leagueLineup.findMany.mockResolvedValue([]);
    prismaMocks.leagueMember.findMany.mockResolvedValue([]);
    // A drafted league whose teams all have players, unless a test empties one.
    prismaMocks.draft.findFirst.mockResolvedValue({ status: 'COMPLETED' });
    prismaMocks.leagueRosterPlayer.findMany.mockImplementation(
      async ({ where }: { where: { memberId: { in: string[] } } }) =>
        where.memberId.in.map((memberId) => ({ memberId }))
    );
    etlMocks.getRoundPlayerStatsResult.mockResolvedValue({ ok: true, stats: [] });
    etlMocks.getRoundMatchesResult.mockResolvedValue({ ok: true, matches: [] });
  });

  it('loads provider data using the mapped AFL round for a versioned fixture', async () => {
    prismaMocks.league.findUnique.mockResolvedValue(leagueWithFixtureVersion(7));
    prismaMocks.leagueCompetitionRound.findFirst.mockResolvedValue({ aflRound: 12 });
    prismaMocks.leagueMatchup.findMany.mockResolvedValue([
      { id: 'matchup-1', homeMemberId: 'member-1', awayMemberId: 'member-2' },
    ]);
    prismaMocks.leagueLineup.findMany.mockResolvedValue([
      {
        id: 'lineup-1',
        memberId: 'member-1',
        players: [
          { id: 'a-1', playerId: 'player-1', slot: 'MID', slotIndex: 0, player: { club: 'GWS' } },
        ],
      },
      {
        id: 'lineup-2',
        memberId: 'member-2',
        players: [
          { id: 'a-2', playerId: 'player-2', slot: 'MID', slotIndex: 0, player: { club: 'GWS' } },
        ],
      },
    ]);

    await recalculateLeagueRoundMatchups({ leagueId: 'league-1', round: 4 });

    const currentFixture = { leagueId: 'league-1', seasonId: 'season-1', fixtureVersion: 7 };
    expect(prismaMocks.leagueCompetitionRound.findFirst).toHaveBeenCalledWith({
      where: { ...currentFixtureRoundWhere(currentFixture), round: 4 },
      select: { aflRound: true, season: { select: { year: true } } },
    });
    expect(prismaMocks.leagueMatchup.findMany).toHaveBeenCalledWith({
      where: { ...currentFixtureMatchupWhere(currentFixture), round: 4 },
    });
    expect(etlMocks.getRoundMatchesResult).toHaveBeenCalledWith(
      new Date().getFullYear(),
      12,
      prismaMocks
    );
    expect(etlMocks.getRoundPlayerStatsResult).toHaveBeenCalledWith(
      new Date().getFullYear(),
      12,
      prismaMocks
    );
  });

  it('loads provider data for the season year of the round, not the calendar year', async () => {
    prismaMocks.league.findUnique.mockResolvedValue(leagueWithFixtureVersion(7));
    prismaMocks.leagueCompetitionRound.findFirst.mockResolvedValue({
      aflRound: 12,
      season: { year: 2025 },
    });
    prismaMocks.leagueMatchup.findMany.mockResolvedValue([
      { id: 'matchup-1', homeMemberId: 'member-1', awayMemberId: 'member-2' },
    ]);
    prismaMocks.leagueLineup.findMany.mockResolvedValue([
      {
        id: 'lineup-1',
        memberId: 'member-1',
        players: [
          { id: 'a-1', playerId: 'player-1', slot: 'MID', slotIndex: 0, player: { club: 'GWS' } },
        ],
      },
      {
        id: 'lineup-2',
        memberId: 'member-2',
        players: [
          { id: 'a-2', playerId: 'player-2', slot: 'MID', slotIndex: 0, player: { club: 'GWS' } },
        ],
      },
    ]);

    await recalculateLeagueRoundMatchups({ leagueId: 'league-1', round: 4 });

    expect(etlMocks.getRoundMatchesResult).toHaveBeenCalledWith(2025, 12, prismaMocks);
    expect(etlMocks.getRoundPlayerStatsResult).toHaveBeenCalledWith(2025, 12, prismaMocks);
  });

  it('refuses to recalculate a finalized round that still has an unscored matchup', async () => {
    prismaMocks.league.findUnique.mockResolvedValue(leagueWithFixtureVersion(7));
    prismaMocks.leagueCompetitionRound.findFirst.mockResolvedValue({ aflRound: 12 });
    prismaMocks.leagueMatchup.findMany.mockResolvedValue([
      { id: 'matchup-1', homeMemberId: 'member-1', awayMemberId: 'member-2', status: 'FINAL' },
      { id: 'matchup-2', homeMemberId: 'member-3', awayMemberId: 'member-4', status: 'SCHEDULED' },
    ]);
    const lineup = (memberId: string, players: number) => ({
      id: `lineup-${memberId}`,
      memberId,
      players: Array.from({ length: players }, (_, index) => ({
        id: `a-${memberId}-${index}`,
        playerId: `player-${memberId}-${index}`,
        slot: 'MID',
        slotIndex: index,
        player: { club: 'GWS' },
      })),
    });
    prismaMocks.leagueLineup.findMany.mockResolvedValue([
      lineup('member-1', 1),
      lineup('member-2', 1),
      lineup('member-3', 1),
    ]);

    const result = await recalculateLeagueRoundMatchups({ leagueId: 'league-1', round: 4 });

    expect(result).toMatchObject({
      blocked: 'UNSCORED_MATCHUP_IN_FINAL_ROUND',
      unscoredMatchupIds: ['matchup-2'],
    });
    expect(carryForwardMock).not.toHaveBeenCalled();
    expect(prismaMocks.$transaction).not.toHaveBeenCalled();
  });

  it('keeps a round open while a matchup with two teams has no scorable lineup', () => {
    const roundStatus = { anyLive: false, allFinal: true };

    expect(
      resolveRecalculatedMatchupStatus({ finalize: true, unresolvedMatchups: 1, roundStatus })
    ).toBe('SCHEDULED');
    expect(
      resolveRecalculatedMatchupStatus({ finalize: true, unresolvedMatchups: 0, roundStatus })
    ).toBe('FINAL');
    expect(
      resolveRecalculatedMatchupStatus({
        finalize: false,
        unresolvedMatchups: 0,
        roundStatus: { anyLive: true, allFinal: false },
      })
    ).toBe('LIVE');
  });

  it('falls back to the fantasy round only for legacy unversioned fixtures', async () => {
    prismaMocks.league.findUnique.mockResolvedValue(leagueWithFixtureVersion(0));
    prismaMocks.leagueMatchup.findMany.mockResolvedValue([
      { id: 'matchup-1', homeMemberId: 'member-1', awayMemberId: 'member-2' },
    ]);
    prismaMocks.leagueLineup.findMany.mockResolvedValue([
      {
        id: 'lineup-1',
        memberId: 'member-1',
        players: [
          { id: 'a-1', playerId: 'player-1', slot: 'MID', slotIndex: 0, player: { club: 'GWS' } },
        ],
      },
      {
        id: 'lineup-2',
        memberId: 'member-2',
        players: [
          { id: 'a-2', playerId: 'player-2', slot: 'MID', slotIndex: 0, player: { club: 'GWS' } },
        ],
      },
    ]);

    await recalculateLeagueRoundMatchups({ leagueId: 'league-1', round: 4 });

    expect(prismaMocks.leagueCompetitionRound.findFirst).not.toHaveBeenCalled();
    expect(etlMocks.getRoundMatchesResult).toHaveBeenCalledWith(
      new Date().getFullYear(),
      4,
      prismaMocks
    );
  });

  it('does not fetch or score a versioned round whose AFL mapping is unavailable', async () => {
    prismaMocks.league.findUnique.mockResolvedValue(leagueWithFixtureVersion(7));
    prismaMocks.leagueCompetitionRound.findFirst.mockResolvedValue({ aflRound: null });

    const result = await recalculateLeagueRoundMatchups({ leagueId: 'league-1', round: 4 });

    expect(etlMocks.getRoundPlayerStatsResult).not.toHaveBeenCalled();
    expect(etlMocks.getRoundMatchesResult).not.toHaveBeenCalled();
    expect(result).toMatchObject({ round: 4, status: 'SCHEDULED', recalculated: 0, scores: [] });
  });

  it.each([
    [
      'the season is not published',
      { competitionStatus: 'SETUP' },
      { aflRound: 12 },
      [],
      { status: 'SCHEDULED', blocked: 'COMPETITION_NOT_PUBLISHED' },
    ],
    ['the round has no AFL round', {}, { aflRound: null }, [], { status: 'SCHEDULED' }],
    [
      'a final round has an unscored matchup',
      {},
      { aflRound: 12 },
      [
        { id: 'matchup-1', homeMemberId: 'member-1', awayMemberId: 'member-2', status: 'FINAL' },
        { id: 'matchup-2', homeMemberId: 'member-3', awayMemberId: 'member-4' },
      ],
      {
        status: 'FINAL',
        blocked: 'UNSCORED_MATCHUP_IN_FINAL_ROUND',
        unscoredMatchupIds: ['matchup-2'],
      },
    ],
    ['no matchup has two teams', {}, { aflRound: 12 }, [], { status: 'SCHEDULED' }],
  ])(
    'reports nothing known about the round when %s',
    async (_label, settings, row, found, extra) => {
      const league = leagueWithFixtureVersion(7);
      prismaMocks.league.findUnique.mockResolvedValue({
        ...league,
        settings: { ...league.settings, ...settings },
      });
      prismaMocks.leagueCompetitionRound.findFirst.mockResolvedValue(row);
      prismaMocks.leagueMatchup.findMany.mockResolvedValue(found);

      expect(await recalculateLeagueRoundMatchups({ leagueId: 'league-1', round: 4 })).toEqual({
        round: 4,
        recalculated: 0,
        scores: [],
        roundStatus: {
          earliestStartAt: null,
          latestEndAt: null,
          anyLive: false,
          allFinal: false,
          hasUnavailableStatus: true,
          matches: [],
        },
        ...extra,
      });
    }
  );

  it('does not calculate scores when the round-scoped stats provider fails', async () => {
    prismaMocks.league.findUnique.mockResolvedValue(leagueWithFixtureVersion(7));
    prismaMocks.leagueCompetitionRound.findFirst.mockResolvedValue({ aflRound: 12 });
    etlMocks.getRoundPlayerStatsResult.mockResolvedValue({
      ok: false,
      error: new Error('provider unavailable'),
    });

    const result = await recalculateLeagueRoundMatchups({
      leagueId: 'league-1',
      round: 4,
      finalize: true,
    });

    expect(result).toMatchObject({
      round: 4,
      status: 'SCHEDULED',
      recalculated: 0,
      scores: [],
      roundStatus: { hasUnavailableStatus: true },
    });
  });

  it.each([
    {
      scenario: 'a participant with no lineup to carry forward',
      lineups: [{ id: 'lineup-1', memberId: 'member-1', players: [{ id: 'assignment-1' }] }],
    },
    {
      scenario: 'an empty participant lineup',
      lineups: [
        { id: 'lineup-1', memberId: 'member-1', players: [{ id: 'assignment-1' }] },
        { id: 'lineup-2', memberId: 'member-2', players: [] },
      ],
    },
  ])(
    'leaves the only matchup unresolved when it has $scenario and the team has players',
    async ({ lineups }) => {
      prismaMocks.league.findUnique.mockResolvedValue(leagueWithFixtureVersion(7));
      prismaMocks.leagueCompetitionRound.findFirst.mockResolvedValue({ aflRound: 12 });
      prismaMocks.leagueMatchup.findMany.mockResolvedValue([
        {
          id: 'matchup-1',
          homeMemberId: 'member-1',
          awayMemberId: 'member-2',
        },
      ]);
      prismaMocks.leagueLineup.findMany.mockResolvedValue(lineups);
      etlMocks.getRoundMatchesResult.mockResolvedValue({ ok: true, matches: [FINAL_MATCH] });

      const result = await recalculateLeagueRoundMatchups({
        leagueId: 'league-1',
        round: 4,
        finalize: true,
      });

      // The round's real status is reported, so the scoring job can name the matchup as the cause.
      expect(result).toMatchObject({
        round: 4,
        status: 'SCHEDULED',
        recalculated: 0,
        scores: [],
        unresolvedMatchupIds: ['matchup-1'],
        roundStatus: { allFinal: true, hasUnavailableStatus: false },
      });
      expect(prismaMocks.$transaction).not.toHaveBeenCalled();
    }
  );

  it('never finalizes a round that has no matchup with two teams yet, such as an unseeded final', async () => {
    prismaMocks.league.findUnique.mockResolvedValue(leagueWithFixtureVersion(7));
    prismaMocks.leagueCompetitionRound.findFirst.mockResolvedValue({ aflRound: 12 });
    prismaMocks.leagueMatchup.findMany.mockResolvedValue([
      { id: 'final-1', phase: 'FINALS', homeMemberId: null, awayMemberId: null },
    ]);
    etlMocks.getRoundMatchesResult.mockResolvedValue({ ok: true, matches: [FINAL_MATCH] });

    const result = await recalculateLeagueRoundMatchups({ leagueId: 'league-1', round: 4 });

    expect(result).toMatchObject({ status: 'SCHEDULED', recalculated: 0 });
    expect(prismaMocks.$transaction).not.toHaveBeenCalled();
  });

  it('does not score or finalize when provider stats omit a lineup player', async () => {
    prismaMocks.league.findUnique.mockResolvedValue(leagueWithFixtureVersion(7));
    prismaMocks.leagueCompetitionRound.findFirst.mockResolvedValue({ aflRound: 12 });
    prismaMocks.leagueMatchup.findMany.mockResolvedValue([
      {
        id: 'matchup-1',
        homeMemberId: 'member-1',
        awayMemberId: 'member-2',
      },
    ]);
    prismaMocks.leagueLineup.findMany.mockResolvedValue([
      {
        id: 'lineup-1',
        memberId: 'member-1',
        players: [
          {
            id: 'assignment-1',
            playerId: 'player-1',
            slot: 'MID',
            slotIndex: 0,
            player: { club: 'GWS' },
          },
        ],
      },
      {
        id: 'lineup-2',
        memberId: 'member-2',
        players: [
          {
            id: 'assignment-2',
            playerId: 'player-2',
            slot: 'MID',
            slotIndex: 0,
            player: { club: 'GWS' },
          },
        ],
      },
    ]);
    etlMocks.getRoundPlayerStatsResult.mockResolvedValue({
      ok: true,
      stats: [
        {
          player_uid: 'player-1',
          round_number: 12,
          status: 'final',
          stats: { goals: 1 },
        },
      ],
    });
    etlMocks.getRoundMatchesResult.mockResolvedValue({
      ok: true,
      matches: [
        {
          match_uid: 'afl-match-1',
          status: 'final',
          home_team: 'GWS Giants',
          away_team: 'Collingwood',
        },
      ],
    });

    const result = await recalculateLeagueRoundMatchups({
      leagueId: 'league-1',
      round: 4,
      finalize: true,
    });

    expect(result).toMatchObject({
      round: 4,
      status: 'SCHEDULED',
      recalculated: 0,
      scores: [],
      roundStatus: { hasUnavailableStatus: true },
    });
    expect(prismaMocks.$transaction).not.toHaveBeenCalled();
  });

  beforeEach(() => {
    // No reviewed Footywire identity links: stats rows keep their own player ids.
    Object.assign(prismaMocks, {
      playerExternalIdentity: { findMany: vi.fn().mockResolvedValue([]) },
    });
  });

  it('carries lineups forward for every matchup participant before scoring', async () => {
    prismaMocks.league.findUnique.mockResolvedValue(leagueWithFixtureVersion(7));
    prismaMocks.leagueCompetitionRound.findFirst.mockResolvedValue({ aflRound: 12 });
    prismaMocks.leagueMatchup.findMany.mockResolvedValue([
      { id: 'matchup-1', homeMemberId: 'member-1', awayMemberId: 'member-2' },
      { id: 'matchup-2', homeMemberId: 'member-3', awayMemberId: null, byeMemberId: 'member-3' },
    ]);

    await recalculateLeagueRoundMatchups({ leagueId: 'league-1', round: 4 });

    expect(carryForwardMock).toHaveBeenCalledWith({
      leagueId: 'league-1',
      round: 4,
      memberIds: ['member-1', 'member-2'],
      nobodyEligible: new Set(),
    });
  });

  it('scores the matchups that have lineups when another matchup is missing one', async () => {
    prismaMocks.league.findUnique.mockResolvedValue(leagueWithFixtureVersion(7));
    prismaMocks.leagueCompetitionRound.findFirst.mockResolvedValue({ aflRound: 12 });
    prismaMocks.leagueMatchup.findMany.mockResolvedValue([
      { id: 'matchup-1', homeMemberId: 'member-1', awayMemberId: 'member-2' },
      { id: 'matchup-2', homeMemberId: 'member-3', awayMemberId: 'member-4' },
    ]);
    const lineup = (memberId: string, playerId: string) => ({
      id: `lineup-${memberId}`,
      memberId,
      players: [
        { id: `a-${playerId}`, playerId, slot: 'MID', slotIndex: 0, player: { club: 'GWS' } },
      ],
    });
    prismaMocks.leagueLineup.findMany.mockResolvedValue([
      lineup('member-1', 'player-1'),
      lineup('member-2', 'player-2'),
      lineup('member-3', 'player-3'),
    ]);
    etlMocks.getRoundPlayerStatsResult.mockResolvedValue({
      ok: true,
      stats: ['player-1', 'player-2'].map((playerUid) => ({
        player_uid: playerUid,
        round_number: 12,
        status: 'live',
        stats: { goals: playerUid === 'player-1' ? 2 : 1 },
      })),
    });
    etlMocks.getRoundMatchesResult.mockResolvedValue({
      ok: true,
      matches: [
        {
          match_uid: 'afl-match-1',
          status: 'scheduled',
          home_team: 'GWS Giants',
          away_team: 'Collingwood',
        },
      ],
    });

    const result = await recalculateLeagueRoundMatchups({ leagueId: 'league-1', round: 4 });

    expect(result).toMatchObject({
      round: 4,
      recalculated: 1,
      unresolvedMatchupIds: ['matchup-2'],
    });
    expect(prismaMocks.$transaction).toHaveBeenCalledTimes(1);
    expect(prismaMocks.leagueMatchup.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'matchup-1' } })
    );
  });
  it('writes every score, the final round and the standings in one locked transaction', async () => {
    prismaMocks.league.findUnique.mockResolvedValue(leagueWithFixtureVersion(7));
    prismaMocks.leagueCompetitionRound.findFirst.mockResolvedValue({ aflRound: 12 });
    prismaMocks.leagueMatchup.findMany.mockResolvedValue([
      { id: 'matchup-1', homeMemberId: 'member-1', awayMemberId: 'member-2' },
      { id: 'matchup-2', homeMemberId: 'member-3', awayMemberId: 'member-4' },
    ]);
    prismaMocks.leagueMember.findMany.mockResolvedValue(
      ['member-1', 'member-2', 'member-3', 'member-4'].map((id) => ({ id, teamName: id }))
    );
    const memberIds = ['member-1', 'member-2', 'member-3', 'member-4'];
    prismaMocks.leagueLineup.findMany.mockResolvedValue(
      memberIds.map((memberId, index) => ({
        id: `lineup-${memberId}`,
        memberId,
        players: [
          {
            id: `a-${index}`,
            playerId: `player-${index}`,
            slot: 'MID',
            slotIndex: 0,
            player: { club: 'GWS' },
          },
        ],
      }))
    );
    etlMocks.getRoundPlayerStatsResult.mockResolvedValue({
      ok: true,
      stats: memberIds.map((_, index) => ({
        player_uid: `player-${index}`,
        round_number: 12,
        status: 'final',
        stats: { minutes: 80, goals: index },
      })),
    });
    etlMocks.getRoundMatchesResult.mockResolvedValue({
      ok: true,
      matches: [
        { match_uid: 'afl-match-1', status: 'final', home_team: 'GWS', away_team: 'Geelong' },
      ],
    });

    const result = await recalculateLeagueRoundMatchups({
      leagueId: 'league-1',
      round: 4,
      finalize: true,
    });

    expect(result).toMatchObject({ status: 'FINAL', recalculated: 2 });
    expect(prismaMocks.$transaction).toHaveBeenCalledTimes(1);
    const [lockCall] = prismaMocks.$executeRaw.mock.invocationCallOrder;
    expect(String(prismaMocks.$executeRaw.mock.calls[0][0])).toContain('UPDATE "League"');
    const writes = [
      ...prismaMocks.leagueMatchup.update.mock.invocationCallOrder,
      ...prismaMocks.leagueMatchupScore.upsert.mock.invocationCallOrder,
      ...prismaMocks.leagueCompetitionRound.update.mock.invocationCallOrder,
      ...prismaMocks.leagueStanding.upsert.mock.invocationCallOrder,
    ];
    expect(writes).toHaveLength(2 + 4 + 1 + 4);
    expect(Math.min(...writes)).toBeGreaterThan(lockCall);
  });

  it('writes the same score fields for a new and a rescored row, mirrored for the away team', async () => {
    prismaMocks.league.findUnique.mockResolvedValue({
      ...leagueWithFixtureVersion(7),
      categoriesJson: ['goals', 'tackles', 'inside50s', 'intercepts'],
    });
    prismaMocks.leagueCompetitionRound.findFirst.mockResolvedValue({ aflRound: 12 });
    prismaMocks.leagueMatchup.findMany.mockResolvedValue([
      { id: 'matchup-1', homeMemberId: 'member-1', awayMemberId: 'member-2' },
    ]);
    prismaMocks.leagueLineup.findMany.mockResolvedValue(
      ['1', '2'].map((id) => ({
        id: `lineup-${id}`,
        memberId: `member-${id}`,
        players: [
          {
            id: `a-${id}`,
            playerId: `player-${id}`,
            slot: 'MID',
            slotIndex: 0,
            player: { club: 'GWS' },
          },
        ],
      }))
    );
    const statRow = (id: string, stats: Record<string, number>) => ({
      player_uid: `player-${id}`,
      round_number: 12,
      status: 'final',
      stats: { minutes: 80, ...stats },
    });
    etlMocks.getRoundPlayerStatsResult.mockResolvedValue({
      ok: true,
      stats: [
        statRow('1', { goals: 3, tackles: 5, inside50s: 1, intercepts: 2 }),
        statRow('2', { goals: 1, tackles: 4, inside50s: 6, intercepts: 2 }),
      ],
    });
    etlMocks.getRoundMatchesResult.mockResolvedValue({ ok: true, matches: [FINAL_MATCH] });

    await recalculateLeagueRoundMatchups({ leagueId: 'league-1', round: 4, finalize: true });

    const category = (name: string, homeValue: number, awayValue: number, winner: string) =>
      expect.objectContaining({ category: name, homeValue, awayValue, winner });
    const home = {
      categoriesJson: [
        category('goals', 3, 1, 'home'),
        category('tackles', 5, 4, 'home'),
        category('inside50s', 1, 6, 'away'),
        category('intercepts', 2, 2, 'draw'),
      ],
      categoryWins: 2,
      categoryLosses: 1,
      categoryDraws: 1,
      pointsFor: 11,
      pointsAgainst: 13,
      matchupWin: true,
      matchupLoss: false,
      matchupDraw: false,
      status: 'FINAL',
      finalizedAt: expect.any(Date),
    };
    const away = {
      ...home,
      categoriesJson: [
        category('goals', 1, 3, 'away'),
        category('tackles', 4, 5, 'away'),
        category('inside50s', 6, 1, 'home'),
        category('intercepts', 2, 2, 'draw'),
      ],
      categoryWins: 1,
      categoryLosses: 2,
      pointsFor: 13,
      pointsAgainst: 11,
      matchupWin: false,
      matchupLoss: true,
    };
    const upsertOf = (memberId: string, fields: typeof home) => ({
      where: { matchupId_memberId: { matchupId: 'matchup-1', memberId } },
      create: {
        leagueId: 'league-1',
        seasonId: 'season-1',
        matchupId: 'matchup-1',
        memberId,
        round: 4,
        ...fields,
      },
      update: fields,
    });
    expect(prismaMocks.leagueMatchupScore.upsert.mock.calls).toEqual([
      [upsertOf('member-1', home)],
      [upsertOf('member-2', away)],
    ]);
  });

  describe('a team with no players', () => {
    const lineup = (memberId: string, playerId: string) => ({
      id: `lineup-${memberId}`,
      memberId,
      players: [
        { id: `a-${playerId}`, playerId, slot: 'MID', slotIndex: 0, player: { club: 'GWS' } },
      ],
    });
    const forfeitUpdate = expect.objectContaining({
      where: { id: 'matchup-1' },
      data: expect.objectContaining({
        status: 'FINAL',
        winnerMemberId: 'member-1',
        homeCategoryWins: 1,
        awayCategoryWins: 0,
      }),
    });

    beforeEach(() => {
      prismaMocks.league.findUnique.mockResolvedValue(leagueWithFixtureVersion(7));
      prismaMocks.leagueCompetitionRound.findFirst.mockResolvedValue({ aflRound: 12 });
      prismaMocks.leagueMatchup.findMany.mockResolvedValue([
        { id: 'matchup-1', homeMemberId: 'member-1', awayMemberId: 'member-2' },
      ]);
      prismaMocks.leagueLineup.findMany.mockResolvedValue([lineup('member-1', 'player-1')]);
      prismaMocks.leagueRosterPlayer.findMany.mockResolvedValue([]);
      etlMocks.getRoundPlayerStatsResult.mockResolvedValue({
        ok: true,
        stats: [
          {
            player_uid: 'player-1',
            round_number: 12,
            status: 'final',
            stats: { minutes: 80, goals: 2 },
          },
        ],
      });
      etlMocks.getRoundMatchesResult.mockResolvedValue({ ok: true, matches: [FINAL_MATCH] });
    });

    it('forfeits once the round is over, and the round is final', async () => {
      const result = await recalculateLeagueRoundMatchups({ leagueId: 'league-1', round: 4 });

      expect(result).toMatchObject({ status: 'FINAL', recalculated: 1, unresolvedMatchupIds: [] });
      expect(prismaMocks.leagueMatchup.update).toHaveBeenCalledWith(forfeitUpdate);
      expect(
        prismaMocks.leagueMatchupScore.upsert.mock.calls.map(([call]) => call.create)
      ).toMatchObject([
        { memberId: 'member-1', matchupWin: true, matchupLoss: false, pointsFor: 2 },
        { memberId: 'member-2', matchupWin: false, matchupLoss: true, categoryLosses: 1 },
      ]);
    });

    it.each([
      ['the draft is not finished', () => prismaMocks.draft.findFirst, { status: 'IN_PROGRESS' }],
      ['the league has no draft', () => prismaMocks.draft.findFirst, null],
      [
        'an AFL match is not final',
        () => etlMocks.getRoundMatchesResult,
        { ok: true, matches: [{ ...FINAL_MATCH, status: 'live' }] },
      ],
      [
        'the stats did not load',
        () => etlMocks.getRoundPlayerStatsResult,
        { ok: false, error: new Error('provider unavailable') },
      ],
      [
        'the matches did not load',
        () => etlMocks.getRoundMatchesResult,
        { ok: false, error: new Error('provider unavailable') },
      ],
    ])('does not forfeit while %s', async (_label, mock, value) => {
      mock().mockResolvedValue(value as never);

      const result = await recalculateLeagueRoundMatchups({ leagueId: 'league-1', round: 4 });

      expect(result).toMatchObject({ recalculated: 0 });
      expect(result?.status).not.toBe('FINAL');
      expect(prismaMocks.$transaction).not.toHaveBeenCalled();
    });

    it('does not forfeit when the default lineups could not be made', async () => {
      carryForwardMock.mockRejectedValueOnce(new Error('database unavailable'));

      await expect(
        recalculateLeagueRoundMatchups({ leagueId: 'league-1', round: 4 })
      ).rejects.toThrow('database unavailable');
      expect(prismaMocks.$transaction).not.toHaveBeenCalled();
    });

    it('makes default lineups only for teams whose matchup is not final', async () => {
      prismaMocks.leagueMatchup.findMany.mockResolvedValue([
        { id: 'matchup-1', homeMemberId: 'member-1', awayMemberId: 'member-2', status: 'FINAL' },
      ]);
      prismaMocks.leagueLineup.findMany.mockResolvedValue([
        lineup('member-1', 'player-1'),
        lineup('member-2', 'player-1'),
      ]);
      // Only the lineup step matters here, so the run stops at the missing stats.
      etlMocks.getRoundPlayerStatsResult.mockResolvedValue({ ok: false, error: new Error('down') });

      await recalculateLeagueRoundMatchups({ leagueId: 'league-1', round: 4 });

      expect(carryForwardMock).toHaveBeenCalledWith({
        leagueId: 'league-1',
        round: 4,
        memberIds: [],
        nobodyEligible: new Set(),
      });
    });
  });
});
