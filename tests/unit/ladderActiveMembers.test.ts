import { beforeEach, describe, expect, it, vi } from 'vitest';

const prismaMocks = vi.hoisted(() => ({
  $transaction: vi.fn(),
  $queryRaw: vi.fn().mockResolvedValue([]),
  league: { findUnique: vi.fn() },
  leagueCompetitionRound: { findFirst: vi.fn(), findMany: vi.fn() },
  leagueMatchup: { findMany: vi.fn() },
  leagueMatchupScore: { findMany: vi.fn() },
  leagueStanding: { findMany: vi.fn() },
  leagueLineup: { findMany: vi.fn() },
  leagueMember: { findMany: vi.fn(), findFirst: vi.fn() },
  aflMatchResult: { findMany: vi.fn().mockResolvedValue([]) },
  playerExternalIdentity: { findMany: vi.fn().mockResolvedValue([]) },
  player: { findMany: vi.fn().mockResolvedValue([]) },
}));

const etlMocks = vi.hoisted(() => ({
  getRoundPlayerStatsResult: vi.fn().mockResolvedValue({ ok: true, stats: [] }),
  getRoundMatchesResult: vi.fn().mockResolvedValue({ ok: true, matches: [] }),
}));

vi.mock('@/lib/prisma', () => ({ prisma: prismaMocks }));
vi.mock('@/server/etl/etlRoundData', () => etlMocks);

import {
  loadLeagueMatchupReadModel,
  recalculateLeagueRoundMatchups,
} from '@/server/leagues/matchupReadModel';
import { loadLeagueStandingsHistory } from '@/server/leagues/standingsHistoryLoader';

const league = {
  id: 'league-1',
  activeSeasonId: 'season-1',
  _count: { seasons: 1 },
  drafts: [],
  migrationSlots: [],
  categoriesJson: ['goals'],
  settings: {
    scoringMode: 'H2H_EACH_CATEGORY',
    fixtureGenerationMode: 'AUTOMATIC',
    lineupSlotsJson: null,
    categoryDirectionsJson: null,
    competitionStatus: 'ACTIVE',
    competitionRulesJson: null,
    competitionRulesVersion: 1,
  },
};

// A removed manager's team must not reach the ladder, standings or finals seeding.
const activeOnly = expect.objectContaining({ where: { leagueId: 'league-1', isActive: true } });

describe('ladder members', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prismaMocks.league.findUnique.mockResolvedValue(league);
    prismaMocks.leagueMember.findFirst.mockResolvedValue({ id: 'member-1' });
    prismaMocks.leagueMember.findMany.mockResolvedValue([]);
    prismaMocks.leagueCompetitionRound.findMany.mockResolvedValue([]);
    prismaMocks.leagueCompetitionRound.findFirst.mockResolvedValue(null);
    prismaMocks.leagueMatchup.findMany.mockResolvedValue([]);
    prismaMocks.leagueMatchupScore.findMany.mockResolvedValue([]);
    prismaMocks.leagueStanding.findMany.mockResolvedValue([]);
    prismaMocks.leagueLineup.findMany.mockResolvedValue([]);
  });

  it('builds the Matchups ladder from active members only', async () => {
    await loadLeagueMatchupReadModel({ leagueId: 'league-1', userId: 'user-1', canManage: false });

    expect(prismaMocks.leagueMember.findMany).toHaveBeenCalledWith(activeOnly);
  });

  it('fails instead of showing 0-0 when the stats cannot be read, unless every result is final', async () => {
    const failed = { ok: false, error: new Error('no connection') };
    etlMocks.getRoundPlayerStatsResult.mockResolvedValue(failed);
    prismaMocks.leagueCompetitionRound.findMany.mockResolvedValue([
      {
        id: 'round-1',
        round: 1,
        aflRound: 1,
        seasonId: 'season-1',
        fixtureVersion: 1,
        status: 'LOCKED',
        season: { year: 2026 },
      },
    ]);
    const team = (id: string) => ({ id, teamName: `Team ${id}`, teamLogoUrl: null });
    const matchup = (status: string) => ({
      id: 'm1',
      round: 1,
      status,
      homeMemberId: 'member-1',
      awayMemberId: 'member-2',
      byeMemberId: null,
      homeMember: team('member-1'),
      awayMember: team('member-2'),
      byeMember: null,
      homeCategoryWins: 0,
      awayCategoryWins: 0,
      drawnCategories: 0,
      scores: [],
    });
    const load = () =>
      loadLeagueMatchupReadModel({ leagueId: 'league-1', userId: 'user-1', canManage: false });

    try {
      prismaMocks.leagueMatchup.findMany.mockResolvedValue([matchup('SCHEDULED')]);
      await expect(load()).rejects.toThrow('could not be read');

      prismaMocks.leagueMatchup.findMany.mockResolvedValue([matchup('FINAL')]);
      await expect(load()).resolves.toMatchObject({ matchups: [{ status: 'FINAL' }] });
    } finally {
      etlMocks.getRoundPlayerStatsResult.mockResolvedValue({ ok: true, stats: [] });
    }
  });

  it("uses only rounds of the active season's current fixture", async () => {
    const round = (number: number, seasonId: string, fixtureVersion: number) => ({
      id: `${seasonId}-${fixtureVersion}-${number}`,
      round: number,
      aflRound: null,
      status: 'SCHEDULED',
      seasonId,
      fixtureVersion,
      season: { year: 2026 },
    });
    prismaMocks.leagueCompetitionRound.findMany.mockResolvedValue([
      round(1, 'season-1', 1),
      round(2, 'season-1', 0),
      round(3, 'season-0', 1),
    ]);

    const model = await loadLeagueMatchupReadModel({
      leagueId: 'league-1',
      userId: 'user-1',
      canManage: false,
    });

    expect(model?.availableRounds).toEqual([1]);
  });

  it("returns the viewer's matchup, or another one of the round when asked", async () => {
    const team = (id: string) => ({ id, teamName: `Team ${id}`, teamLogoUrl: null });
    const matchup = (id: string, home: string, away: string) => ({
      id,
      round: 1,
      status: 'SCHEDULED',
      homeMemberId: home,
      awayMemberId: away,
      byeMemberId: null,
      homeMember: team(home),
      awayMember: team(away),
      byeMember: null,
      homeCategoryWins: 0,
      awayCategoryWins: 0,
      drawnCategories: 0,
      scores: [],
    });
    prismaMocks.leagueMatchup.findMany.mockResolvedValue([
      matchup('other', 'member-2', 'member-3'),
      matchup('mine', 'member-1', 'member-4'),
    ]);
    const load = (matchupId?: string) =>
      loadLeagueMatchupReadModel({
        leagueId: 'league-1',
        userId: 'user-1',
        canManage: false,
        matchupId,
      });

    const own = await load();
    expect(own?.matchups.map((card) => card.id)).toEqual(['mine']);
    expect(own?.leagueMatchups.map((card) => [card.id, card.isViewer])).toEqual([
      ['mine', true],
      ['other', false],
    ]);
    expect((await load('other'))?.matchups.map((card) => card.id)).toEqual(['other']);
    expect((await load('another-league'))?.matchups.map((card) => card.id)).toEqual(['mine']);
  });

  it("names the viewer's bye, whichever matchup is open", async () => {
    const team = (id: string) => ({ id, teamName: `Team ${id}`, teamLogoUrl: null });
    const row = { round: 1, status: 'SCHEDULED', scores: [] };
    prismaMocks.leagueMatchup.findMany.mockResolvedValue([
      {
        ...row,
        id: 'other',
        homeMemberId: 'member-2',
        awayMemberId: 'member-3',
        homeMember: team('member-2'),
        awayMember: team('member-3'),
      },
      { ...row, id: 'their-bye', byeMemberId: 'member-4', byeMember: team('member-4') },
      { ...row, id: 'my-bye', byeMemberId: 'member-1', byeMember: team('member-1') },
    ]);
    const load = (matchupId?: string) =>
      loadLeagueMatchupReadModel({
        leagueId: 'league-1',
        userId: 'user-1',
        canManage: false,
        matchupId,
      });

    const viewerBye = { id: 'my-bye', teamName: 'Team member-1', teamLogoUrl: null };
    const own = await load();
    expect(own?.matchups.map((card) => card.id)).toEqual(['my-bye']);
    expect(own?.viewerBye).toEqual(viewerBye);
    const other = await load('other');
    expect(other?.matchups.map((card) => card.id)).toEqual(['other']);
    expect(other?.viewerBye).toEqual(viewerBye);
    prismaMocks.leagueMember.findFirst.mockResolvedValue({ id: 'member-2' });
    expect((await load())?.viewerBye).toBeUndefined();
  });

  it("shows a past round's game for the club a player played for then, not his club now", async () => {
    const team = (id: string) => ({ id, teamName: `Team ${id}`, teamLogoUrl: null });
    prismaMocks.leagueCompetitionRound.findMany.mockResolvedValue([
      {
        id: 'r1',
        round: 1,
        aflRound: 1,
        seasonId: 'season-1',
        fixtureVersion: 1,
        status: 'FINAL',
        season: { year: 2026 },
      },
    ]);
    prismaMocks.leagueMatchup.findMany.mockResolvedValue([
      {
        id: 'mine',
        round: 1,
        status: 'FINAL',
        homeMemberId: 'member-1',
        awayMemberId: 'member-2',
        homeMember: team('member-1'),
        awayMember: team('member-2'),
        scores: [],
      },
    ]);
    prismaMocks.leagueLineup.findMany.mockResolvedValue([
      {
        memberId: 'member-1',
        players: ['moved', 'no-row'].map((playerId, slotIndex) => ({
          playerId,
          slot: 'MID',
          slotIndex,
          player: { name: playerId, position: 'MID', club: 'Carlton' },
        })),
      },
    ]);
    etlMocks.getRoundMatchesResult.mockResolvedValueOnce({
      ok: true,
      matches: [
        {
          match_uid: '2026-R1-GEE-HAW',
          home_team: 'Geelong',
          away_team: 'Hawthorn',
          status: 'final',
        },
        {
          match_uid: '2026-R1-CAR-SYD',
          home_team: 'Carlton',
          away_team: 'Sydney',
          status: 'final',
        },
      ],
    });
    etlMocks.getRoundPlayerStatsResult.mockResolvedValueOnce({
      ok: true,
      stats: [
        {
          player_uid: 'moved',
          match_uid: '2026-R1-GEE-HAW',
          team: 'Geelong',
          round: 1,
          stats: { goals: 2 },
        },
      ],
    });

    const model = await loadLeagueMatchupReadModel({
      leagueId: 'league-1',
      userId: 'user-1',
      canManage: false,
    });

    expect(
      model?.matchups[0]?.homeMember?.players.map(({ playerId, club, game }) => [
        playerId,
        club,
        game && 'opponent' in game ? game.opponent : null,
      ])
    ).toEqual([
      ['moved', 'Geelong', 'Hawthorn'],
      ['no-row', 'Carlton', 'Sydney'],
    ]);
  });

  it('hides the lineup and score of a finalist who has left', async () => {
    const team = (id: string, isActive: boolean) => ({
      id,
      teamName: `Team ${id}`,
      teamLogoUrl: null,
      isActive,
    });
    const lineup = (memberId: string, playerId: string) => ({
      memberId,
      players: [
        {
          playerId,
          slot: 'MID',
          slotIndex: 0,
          player: { name: playerId, position: 'MID', club: 'Carlton' },
        },
      ],
    });
    prismaMocks.leagueCompetitionRound.findMany.mockResolvedValue([
      {
        id: 'r1',
        round: 1,
        aflRound: 1,
        seasonId: 'season-1',
        fixtureVersion: 1,
        status: 'LIVE',
        season: { year: 2026 },
      },
    ]);
    prismaMocks.leagueMatchup.findMany.mockResolvedValue([
      {
        id: 'final',
        round: 1,
        phase: 'FINALS',
        status: 'LIVE',
        homeMemberId: 'member-1',
        awayMemberId: 'departed',
        byeMemberId: null,
        homeMember: team('member-1', true),
        awayMember: team('departed', false),
        byeMember: null,
        scores: [],
      },
    ]);
    prismaMocks.leagueLineup.findMany.mockResolvedValue([
      lineup('member-1', 'stayed'),
      lineup('departed', 'gone'),
    ]);
    etlMocks.getRoundMatchesResult.mockResolvedValueOnce({
      ok: true,
      matches: [
        {
          match_uid: '2026-R1-CAR-SYD',
          home_team: 'Carlton',
          away_team: 'Sydney',
          status: 'final',
        },
      ],
    });
    etlMocks.getRoundPlayerStatsResult.mockResolvedValueOnce({
      ok: true,
      stats: [
        ['stayed', 2],
        ['gone', 5],
      ].map(([player_uid, goals]) => ({
        player_uid,
        match_uid: '2026-R1-CAR-SYD',
        team: 'Carlton',
        round: 1,
        stats: { goals },
      })),
    });

    const model = await loadLeagueMatchupReadModel({
      leagueId: 'league-1',
      userId: 'user-1',
      canManage: false,
    });

    const card = model?.matchups[0];
    expect(card?.homeMember?.players.map((player) => player.playerId)).toEqual(['stayed']);
    expect(card?.awayMember?.players).toEqual([]);
    expect(card?.categoryRows[0]).toMatchObject({ homeValue: 2, awayValue: null });
    // The forfeit hangs on this field, so the read has to ask for it.
    const member = { select: expect.objectContaining({ isActive: true }) };
    expect(prismaMocks.leagueMatchup.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        include: expect.objectContaining({
          homeMember: member,
          awayMember: member,
          byeMember: member,
        }),
      })
    );
  });

  it.each([
    ['on a bye', [{ id: 'my-bye', byeMemberId: 'member-1', byeMember: { id: 'member-1' } }]],
    ['with no matchup', []],
  ])("shows a No Losers viewer %s the round's stored results, read once", async (_, rows) => {
    prismaMocks.league.findUnique.mockResolvedValue({
      ...league,
      settings: { ...league.settings, leagueFormat: 'NO_LOSERS' },
    });
    prismaMocks.leagueCompetitionRound.findMany.mockResolvedValue([
      {
        id: 'r1',
        round: 1,
        aflRound: 4,
        seasonId: 'season-1',
        fixtureVersion: 1,
        status: 'FINAL',
        season: { year: 2026 },
      },
    ]);
    prismaMocks.leagueMatchup.findMany.mockResolvedValue(
      rows.map((row) => ({ ...row, round: 1, status: 'SCHEDULED', scores: [] }))
    );
    prismaMocks.aflMatchResult.findMany.mockResolvedValueOnce([
      {
        id: 'result-1',
        matchUid: '2026-R4-GEE-HAW',
        homeClub: 'Geelong',
        awayClub: 'Hawthorn',
        homePoints: 90,
        awayPoints: 60,
        status: 'FINAL',
      },
    ]);

    const model = await loadLeagueMatchupReadModel({
      leagueId: 'league-1',
      userId: 'user-1',
      canManage: false,
    });

    expect(model?.noLosersRound?.games).toEqual([
      expect.objectContaining({ matchUid: '2026-R4-GEE-HAW', homePoints: 90, awayPoints: 60 }),
    ]);
    expect(prismaMocks.aflMatchResult.findMany).toHaveBeenCalledTimes(1);
  });

  it('builds the Standings ladder from active members only', async () => {
    await loadLeagueStandingsHistory('league-1');

    expect(prismaMocks.leagueMember.findMany).toHaveBeenCalledWith(activeOnly);
  });

  it('recalculates standings and seeds finals from active members only', async () => {
    await recalculateLeagueRoundMatchups({ leagueId: 'league-1', round: 1 });

    expect(prismaMocks.leagueMember.findMany).toHaveBeenCalledWith(activeOnly);
  });
});
