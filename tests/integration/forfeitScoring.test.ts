/**
 * A fantasy team with no players (its manager dropped the whole squad, or the account was deleted
 * before the draft) forfeits once the round's AFL matches are final, so the round finishes and the
 * ladder moves for everyone else (owner decision 2026-12-23). A team that has players but no lineup
 * is a data error and still holds the round open. Runs the real recalculation, default lineups and
 * ladder on PostgreSQL; only the AFL provider is stubbed.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

const provider = vi.hoisted(() => ({
  status: 'final',
  stats: {} as Record<string, { goals: number; clangers: number }>,
}));
vi.mock('@/server/etl/etlRoundData', () => ({
  getRoundMatches: vi.fn().mockResolvedValue([]),
  getRoundMatchesResult: vi.fn(() =>
    Promise.resolve({
      ok: true,
      matches: [
        { match_uid: 'afl-1', status: provider.status, home_team: 'GWS', away_team: 'Geelong' },
      ],
    })
  ),
  getRoundPlayerStatsResult: vi.fn(() =>
    Promise.resolve({
      ok: true,
      stats: Object.entries(provider.stats).map(([playerId, stats]) => ({
        player_uid: playerId,
        round_number: 5,
        status: provider.status,
        stats: { minutes: 80, ...stats },
      })),
    })
  ),
}));

/** While true, another change holds every league. */
const league = vi.hoisted(() => ({ busy: false }));
vi.mock('@/server/leagues/leagueRowLock', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/server/leagues/leagueRowLock')>();
  return {
    ...real,
    lockLeagueRowOrBusy: (...args: Parameters<typeof real.lockLeagueRowOrBusy>) =>
      league.busy
        ? Promise.reject(new real.LeagueBusyError(args[1]))
        : real.lockLeagueRowOrBusy(...args),
  };
});

import { prisma } from '@/lib/prisma';
import { recalculateLeagueRoundMatchups } from '@/server/leagues/matchupReadModel';

import { deleteLeagueFixtures } from './helpers/deleteLeagueFixtures';

const LEAGUE = 'int-forfeit-league';
const SETTINGS = 'int-forfeit-settings';
const SEASON = 'int-forfeit-2026';
const NUMBERS = [1, 2, 3, 4];
const USERS = NUMBERS.map((n) => `int-forfeit-u${n}`);
const [M1, M2, M3, M4] = NUMBERS.map((n) => `int-forfeit-m${n}`) as [
  string,
  string,
  string,
  string,
];
const MEMBERS = [M1, M2, M3, M4];
const PLAYERS = NUMBERS.map((n) => `int-forfeit-p${n}`);
const ROUND = 1;
/** Team 1 v team 2, and team 3 v team 4. */
const MATCHUPS = ['int-forfeit-x1', 'int-forfeit-x2'] as const;

const removeFixture = () =>
  deleteLeagueFixtures(prisma, {
    leagueIds: [LEAGUE],
    playerIds: PLAYERS,
    settingsIds: [SETTINGS],
    userIds: USERS,
  });

const playerOf = (memberId: string) => PLAYERS[MEMBERS.indexOf(memberId)]!;

const giveRoster = (memberId: string) =>
  prisma.leagueRosterPlayer.create({
    data: { leagueId: LEAGUE, memberId, playerId: playerOf(memberId) },
  });

const dropSquad = (memberId: string) =>
  prisma.leagueRosterPlayer.deleteMany({ where: { leagueId: LEAGUE, memberId } });

/** A drafted four-team league with one player a team and a round of two matchups. */
async function seedLeague() {
  await removeFixture();
  await prisma.user.createMany({
    data: USERS.map((id) => ({
      id,
      email: `${id}@statly.local`,
      passwordHash: 'x',
      displayName: id,
    })),
  });
  await prisma.leagueSettings.create({
    data: {
      id: SETTINGS,
      rosterSize: 1,
      benchSize: 0,
      maxTeams: 4,
      pickSeconds: 120,
      draftType: 'SNAKE',
      pickOrder: 'MANUAL',
      waiverRule: 'ROLLING',
      timeZone: 'Australia/Melbourne',
      locked: false,
      competitionRulesVersion: 1,
      competitionStatus: 'ACTIVE',
      scoringMode: 'H2H_MOST_CATEGORIES',
      categoryDirectionsJson: { goals: 'HIGH_WINS', clangers: 'LOW_WINS' },
    },
  });
  await prisma.league.create({
    data: {
      id: LEAGUE,
      name: 'Forfeits',
      inviteCode: 'INTFORF',
      ownerId: USERS[0]!,
      settingsId: SETTINGS,
      categoriesJson: ['goals', 'clangers'],
    },
  });
  await prisma.leagueSeason.create({
    data: { id: SEASON, leagueId: LEAGUE, label: '2026 season', year: 2026 },
  });
  await prisma.league.update({ where: { id: LEAGUE }, data: { activeSeasonId: SEASON } });
  await prisma.leagueMember.createMany({
    data: MEMBERS.map((id, index) => ({
      id,
      leagueId: LEAGUE,
      userId: USERS[index]!,
      role: index === 0 ? ('OWNER' as const) : ('MANAGER' as const),
      teamName: id,
    })),
  });
  await prisma.draft.create({
    data: {
      leagueId: LEAGUE,
      seasonId: SEASON,
      status: 'COMPLETED',
      totalPicks: 4,
      completedAt: new Date('2026-03-01T00:00:00.000Z'),
    },
  });
  await prisma.player.createMany({
    data: PLAYERS.map((id) => ({ id, name: id, club: 'GWS', position: 'MID' })),
  });
  for (const memberId of MEMBERS) await giveRoster(memberId);
  // Round 2 stays open, so the regular season is not over and no finals are seeded.
  for (const round of [ROUND, 2]) {
    await prisma.leagueCompetitionRound.create({
      data: {
        id: `int-forfeit-r${round}`,
        leagueId: LEAGUE,
        seasonId: SEASON,
        fixtureVersion: 1,
        round,
        aflRound: 4 + round,
        status: 'SCHEDULED',
        publishedAt: new Date('2026-02-01T00:00:00.000Z'),
      },
    });
  }
  for (const [id, homeMemberId, awayMemberId] of [
    [MATCHUPS[0], M1, M2],
    [MATCHUPS[1], M3, M4],
  ] as const) {
    await prisma.leagueMatchup.create({
      data: {
        id,
        leagueId: LEAGUE,
        round: ROUND,
        fixtureVersion: 1,
        competitionRoundId: 'int-forfeit-r1',
        homeMemberId,
        awayMemberId,
      },
    });
  }
}

const score = () => recalculateLeagueRoundMatchups({ leagueId: LEAGUE, round: ROUND });
const matchup = (id: string) => prisma.leagueMatchup.findUniqueOrThrow({ where: { id } });
const roundStatus = async () =>
  (await prisma.leagueCompetitionRound.findUniqueOrThrow({ where: { id: 'int-forfeit-r1' } }))
    .status;
const scoreRow = (matchupId: string, memberId: string) =>
  prisma.leagueMatchupScore.findUniqueOrThrow({
    where: { matchupId_memberId: { matchupId, memberId } },
  });
const ladder = async () =>
  Object.fromEntries(
    (await prisma.leagueStanding.findMany({ where: { leagueId: LEAGUE, seasonId: SEASON } })).map(
      (row) => [
        row.memberId,
        [row.wins, row.losses, row.draws, row.categoryWins, row.categoryLosses, row.categoryDraws],
      ]
    )
  );

describe('scoring a round with a team that has no players', () => {
  beforeEach(async () => {
    await seedLeague();
    provider.status = 'final';
    provider.stats = {
      [PLAYERS[0]!]: { goals: 3, clangers: 1 },
      [PLAYERS[1]!]: { goals: 1, clangers: 4 },
      [PLAYERS[2]!]: { goals: 2, clangers: 5 },
      [PLAYERS[3]!]: { goals: 0, clangers: 0 },
    };
  });
  afterAll(removeFixture);

  it('gives the opponent the win on its real totals while the rest of the round scores', async () => {
    await dropSquad(M4);

    await expect(score()).resolves.toMatchObject({
      status: 'FINAL',
      recalculated: 2,
      unresolvedMatchupIds: [],
    });

    expect(await roundStatus()).toBe('FINAL');
    expect(await matchup(MATCHUPS[1])).toMatchObject({
      status: 'FINAL',
      winnerMemberId: M3,
      homeCategoryWins: 2,
      awayCategoryWins: 0,
      drawnCategories: 0,
    });
    const winner = await scoreRow(MATCHUPS[1], M3);
    expect(winner).toMatchObject({ matchupWin: true, matchupLoss: false, pointsFor: 7 });
    // Lower wins for clangers: the empty team has no value there, not a winning zero.
    expect(winner.categoriesJson).toMatchObject([
      { category: 'goals', homeValue: 2, awayValue: null, winner: 'home', forfeit: 'away' },
      { category: 'clangers', homeValue: 5, awayValue: null, winner: 'home', forfeit: 'away' },
    ]);
    const loser = await scoreRow(MATCHUPS[1], M4);
    expect(loser).toMatchObject({
      matchupWin: false,
      matchupLoss: true,
      matchupDraw: false,
      pointsFor: 0,
      pointsAgainst: 7,
    });
    expect(loser.categoriesJson).toMatchObject([
      { category: 'goals', homeValue: null, awayValue: 2, winner: 'away', forfeit: 'home' },
      { category: 'clangers', homeValue: null, awayValue: 5, winner: 'away', forfeit: 'home' },
    ]);
    expect(await ladder()).toEqual({
      [M1]: [1, 0, 0, 2, 0, 0],
      [M2]: [0, 1, 0, 0, 2, 0],
      [M3]: [1, 0, 0, 2, 0, 0],
      [M4]: [0, 1, 0, 0, 2, 0],
    });
  });

  it('forfeits a team whose only players joined after the round locked', async () => {
    const lockedAt = new Date('2026-03-19T08:00:00.000Z');
    await prisma.leagueCompetitionRound.update({
      where: { id: 'int-forfeit-r1' },
      data: { startsAt: lockedAt, lockedAt },
    });
    await dropSquad(M4);
    await prisma.leagueRosterPlayer.create({
      data: {
        leagueId: LEAGUE,
        memberId: M4,
        playerId: playerOf(M4),
        acquiredBy: 'FREE_AGENT',
        acquiredAt: new Date('2026-03-20T00:00:00.000Z'),
      },
    });

    await expect(score()).resolves.toMatchObject({ status: 'FINAL', unresolvedMatchupIds: [] });
    expect(await matchup(MATCHUPS[1])).toMatchObject({ status: 'FINAL', winnerMemberId: M3 });
    expect(
      await prisma.leagueLineup.count({ where: { leagueId: LEAGUE, memberId: M4, round: ROUND } })
    ).toBe(0);
  });

  it('waits for the round to end before anyone forfeits', async () => {
    await dropSquad(M4);
    provider.status = 'live';

    await expect(score()).resolves.toMatchObject({
      status: 'LIVE',
      recalculated: 1,
      unresolvedMatchupIds: [MATCHUPS[1]],
    });
    expect((await matchup(MATCHUPS[1])).status).toBe('SCHEDULED');
  });

  it.each(['H2H_MOST_CATEGORIES', 'H2H_EACH_CATEGORY'] as const)(
    'gives both teams a loss when neither has players (%s)',
    async (scoringMode) => {
      await prisma.leagueSettings.update({ where: { id: SETTINGS }, data: { scoringMode } });
      await dropSquad(M3);
      await dropSquad(M4);

      await expect(score()).resolves.toMatchObject({ status: 'FINAL', recalculated: 2 });

      expect(await matchup(MATCHUPS[1])).toMatchObject({
        status: 'FINAL',
        winnerMemberId: null,
        homeCategoryWins: 0,
        awayCategoryWins: 0,
        drawnCategories: 0,
      });
      const losses = scoringMode === 'H2H_EACH_CATEGORY' ? 2 : 1;
      expect(await ladder()).toMatchObject({
        [M3]: [0, losses, 0, 0, 2, 0],
        [M4]: [0, losses, 0, 0, 2, 0],
      });
    }
  );

  it('finishes the round when every team in the league is empty', async () => {
    for (const memberId of MEMBERS) await dropSquad(memberId);
    provider.stats = {};

    await expect(score()).resolves.toMatchObject({ status: 'FINAL', recalculated: 2 });
    expect(Object.values(await ladder())).toEqual(MEMBERS.map(() => [0, 1, 0, 0, 2, 0]));
  });

  it('picks a team for a lineup with nobody in it, so the round can finish', async () => {
    // A drop or a trade can empty a saved lineup, and nothing else would end the round.
    const lineup = await prisma.leagueLineup.create({
      data: { leagueId: LEAGUE, seasonId: SEASON, memberId: M4, round: ROUND },
    });

    await expect(score()).resolves.toMatchObject({ status: 'FINAL', recalculated: 2 });
    expect(await roundStatus()).toBe('FINAL');
    expect(
      await prisma.leagueLineupPlayer.count({ where: { lineupId: lineup.id } })
    ).toBeGreaterThan(0);
  });

  it('leaves a team with players but no lineup unresolved, and the round open', async () => {
    // Its lineup could not be picked while another change held the league.
    league.busy = true;
    try {
      await expect(score()).resolves.toMatchObject({ status: 'SCHEDULED' });
    } finally {
      league.busy = false;
    }
    expect(await roundStatus()).toBe('SCHEDULED');
    expect(await ladder()).toEqual({});
  });

  it('does not forfeit before the draft is complete', async () => {
    await dropSquad(M4);
    await prisma.draft.update({ where: { seasonId: SEASON }, data: { status: 'PAUSED' } });

    await expect(score()).resolves.toMatchObject({ unresolvedMatchupIds: [MATCHUPS[1]] });
    expect(await roundStatus()).toBe('SCHEDULED');
  });

  describe('a forfeit that is already final', () => {
    beforeEach(async () => {
      await dropSquad(M4);
      await score();
      // The manager comes back and picks up a player who would have won the matchup.
      await giveRoster(M4);
      provider.stats[PLAYERS[3]!] = { goals: 9, clangers: 0 };
    });

    it('stands when the round is scored again, and the team gets no lineup for it', async () => {
      const before = await matchup(MATCHUPS[1]);

      await expect(score()).resolves.toMatchObject({ status: 'FINAL', unresolvedMatchupIds: [] });

      const after = await matchup(MATCHUPS[1]);
      expect(after).toMatchObject({ status: 'FINAL', winnerMemberId: M3, homeCategoryWins: 2 });
      // Stamped with the rest of the round, or the stat-correction job would pick the round forever.
      expect(after.finalizedAt!.getTime()).toBeGreaterThan(before.finalizedAt!.getTime());
      expect(
        await prisma.leagueLineup.count({
          where: { leagueId: LEAGUE, memberId: M4, round: ROUND },
        })
      ).toBe(0);
      expect(await prisma.leagueCompetitionAudit.count({ where: { leagueId: LEAGUE } })).toBe(0);
    });

    it("follows a correction to the opponent's stats without changing who won", async () => {
      provider.stats[PLAYERS[2]!] = { goals: 0, clangers: 8 };

      await score();

      expect((await matchup(MATCHUPS[1])).winnerMemberId).toBe(M3);
      expect(await scoreRow(MATCHUPS[1], M3)).toMatchObject({ pointsFor: 8, categoryWins: 2 });
      expect(
        await prisma.leagueCompetitionAudit.count({
          where: { leagueId: LEAGUE, eventType: 'FINAL_ROUND_RESCORED' },
        })
      ).toBe(1);
    });

    it('stays final when a re-score sends the other matchups back to live', async () => {
      provider.status = 'live';
      await expect(score()).resolves.toMatchObject({ status: 'LIVE', recalculated: 1 });

      expect((await matchup(MATCHUPS[0])).status).toBe('LIVE');
      expect(await matchup(MATCHUPS[1])).toMatchObject({ status: 'FINAL', winnerMemberId: M3 });

      provider.status = 'final';
      await expect(score()).resolves.toMatchObject({ status: 'FINAL', recalculated: 2 });
      expect(await matchup(MATCHUPS[1])).toMatchObject({ status: 'FINAL', winnerMemberId: M3 });
    });
  });

  it('gives a Bloodsucker who wins by forfeit no bite', async () => {
    await prisma.leagueSettings.update({
      where: { id: SETTINGS },
      data: { leagueFormat: 'BLOODSUCKER', bloodsuckerMemberId: M3 },
    });
    await dropSquad(M4);

    await expect(score()).resolves.toMatchObject({ status: 'FINAL' });

    expect((await matchup(MATCHUPS[1])).winnerMemberId).toBe(M3);
    expect(await prisma.leagueBite.count({ where: { leagueId: LEAGUE } })).toBe(0);
  });
});
