/**
 * Finals when coaches have left the league (owner decision 2026-12-23): a missing finalist gives the
 * opponent a walkover, so the season always reaches its Grand Final. Before this, a league with fewer
 * active teams than its finals need never had its finals seeded, so it could never finish or start
 * another season. Whole seasons are played here through the hourly scoring run, and coaches leave the
 * way they really do, by deleting their account; only the AFL provider is stubbed.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/firebaseAdmin', () => ({
  adminAuth: { deleteUser: vi.fn() },
  firebaseAdminIsDisabled: () => true,
}));

const provider = vi.hoisted(() => ({ goals: {} as Record<string, number> }));
vi.mock('@/server/etl/etlRoundData', () => ({
  getRoundMatches: vi.fn().mockResolvedValue([]),
  getRoundMatchesResult: vi.fn(() =>
    Promise.resolve({
      ok: true,
      matches: [{ match_uid: 'afl-1', status: 'final', home_team: 'GWS', away_team: 'Geelong' }],
    })
  ),
  getRoundPlayerStatsResult: vi.fn((_season: number, round: number) =>
    Promise.resolve({
      ok: true,
      stats: Object.entries(provider.goals).map(([playerId, goals]) => ({
        player_uid: playerId,
        round_number: round,
        status: 'final',
        stats: { minutes: 80, goals },
      })),
    })
  ),
}));

import { prisma } from '@/lib/prisma';
import { deleteAccountForUser } from '@/server/account/deleteAccount';
import {
  loadLeagueMatchupReadModel,
  recalculateLeagueRoundMatchups,
} from '@/server/leagues/matchupReadModel';
import { loadPastSeasons } from '@/server/leagues/pastSeasons';
import { scoreStartedLeagueRounds } from '@/server/leagues/roundScoringSchedule';
import { loadLeagueStandingsHistory } from '@/server/leagues/standingsHistoryLoader';
import { startNextSeason } from '@/server/leagues/startNextSeason';

import { deleteLeagueFixtures } from './helpers/deleteLeagueFixtures';

const P = 'int-finals-missing';
const LEAGUE = `${P}-league`;
const SETTINGS = `${P}-settings`;
const SEASON = `${P}-2026`;
const [A, B, C, D] = ['a', 'b', 'c', 'd'].map((key) => `${P}-m-${key}`) as [
  string,
  string,
  string,
  string,
];
const MEMBERS = [A, B, C, D];
const userOf = (memberId: string) => `${memberId}-user`;
const playerOf = (memberId: string) => `${memberId}-player`;

const DAY_MS = 24 * 60 * 60 * 1000;
const FIRST_ROUND = new Date('2026-08-01T09:00:00.000Z');
/** The start of a round, one a week. */
const startOf = (round: number) => new Date(FIRST_ROUND.getTime() + (round - 1) * 7 * DAY_MS);
/** Two days into a round, when the hourly run scores it. */
const during = (round: number) => new Date(startOf(round).getTime() + 2 * DAY_MS);

const removeFixture = () =>
  deleteLeagueFixtures(prisma, {
    leagueIds: [LEAGUE],
    playerIds: MEMBERS.map(playerOf),
    settingsIds: [SETTINGS],
    userIds: MEMBERS.map(userOf),
  });

/** A drafted league of one-player teams: a regular round (A v B, C v D), semi-finals, a Grand Final. */
async function seedLeague(): Promise<void> {
  await removeFixture();
  await prisma.user.createMany({
    data: MEMBERS.map((id) => ({
      id: userOf(id),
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
      competitionRulesVersion: 1,
      competitionStatus: 'PUBLISHED',
      scoringMode: 'H2H_MOST_CATEGORIES',
      competitionRulesJson: {
        finalsTeams: 4,
        regularSeasonRounds: 1,
        standingsTieBreakCategory: 'goals',
      },
    },
  });
  await prisma.league.create({
    data: {
      id: LEAGUE,
      name: 'Finals with missing teams',
      inviteCode: 'INTFMIS',
      ownerId: userOf(A),
      settingsId: SETTINGS,
      categoriesJson: ['goals'],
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
      userId: userOf(id),
      role: index === 0 ? ('OWNER' as const) : ('MANAGER' as const),
      teamName: `Team ${id.slice(-1).toUpperCase()}`,
      draftSlot: index + 1,
    })),
  });
  await prisma.draft.create({
    data: { leagueId: LEAGUE, seasonId: SEASON, status: 'COMPLETED', totalPicks: 4 },
  });
  await prisma.player.createMany({
    data: MEMBERS.map((id) => ({
      id: playerOf(id),
      name: playerOf(id),
      club: 'GWS',
      position: 'MID',
    })),
  });
  await prisma.leagueRosterPlayer.createMany({
    data: MEMBERS.map((memberId) => ({
      leagueId: LEAGUE,
      memberId,
      playerId: playerOf(memberId),
    })),
  });
  await addRound(1, 'REGULAR', [
    { homeMemberId: A, awayMemberId: B },
    { homeMemberId: C, awayMemberId: D },
  ]);
  await addRound(2, 'FINALS', [{ bracketKey: 'SF_1_V_4' }, { bracketKey: 'SF_2_V_3' }]);
  await addRound(3, 'FINALS', [{ bracketKey: 'GF' }]);
}

async function addRound(
  round: number,
  phase: 'REGULAR' | 'FINALS',
  matchups: Array<{ homeMemberId: string; awayMemberId: string } | { bracketKey: string }>
) {
  const { id } = await prisma.leagueCompetitionRound.create({
    data: {
      leagueId: LEAGUE,
      seasonId: SEASON,
      fixtureVersion: 1,
      round,
      aflRound: round + 4,
      phase,
      status: 'SCHEDULED',
      startsAt: startOf(round),
    },
  });
  for (const matchup of matchups) {
    await prisma.leagueMatchup.create({
      data: {
        leagueId: LEAGUE,
        round,
        fixtureVersion: 1,
        competitionRoundId: id,
        phase,
        startsAt: startOf(round),
        ...matchup,
      },
    });
  }
}

/** The hourly scoring run, for this league only: other tests share the database. */
const hourlyRun = (now: Date) =>
  scoreStartedLeagueRounds(now, (input) =>
    input.leagueId === LEAGUE ? recalculateLeagueRoundMatchups(input) : Promise.resolve(null)
  );
const scoreRound = (round: number) => recalculateLeagueRoundMatchups({ leagueId: LEAGUE, round });

const setGoals = (goals: Record<string, number>) => {
  provider.goals = Object.fromEntries(
    Object.entries(goals).map(([memberId, value]) => [playerOf(memberId), value])
  );
};
const leave = (memberId: string) => deleteAccountForUser(userOf(memberId));
const dropSquad = (memberId: string) =>
  prisma.leagueRosterPlayer.deleteMany({ where: { leagueId: LEAGUE, memberId } });

const finals = () =>
  prisma.leagueMatchup.findMany({
    where: { leagueId: LEAGUE, phase: 'FINALS' },
    orderBy: [{ round: 'asc' }, { bracketKey: 'asc' }],
  });
/** Each final as [bracket key, home, away, winner]. */
const bracket = async () =>
  (await finals()).map((final) => [
    final.bracketKey,
    final.homeMemberId,
    final.awayMemberId,
    final.winnerMemberId,
  ]);
const EMPTY_BRACKET = [
  ['SF_1_V_4', null, null, null],
  ['SF_2_V_3', null, null, null],
  ['GF', null, null, null],
];
const seedings = async () =>
  (
    await prisma.leagueCompetitionAudit.findMany({
      where: { leagueId: LEAGUE, eventType: 'FINALS_RESEEDED' },
      orderBy: { createdAt: 'asc' },
    })
  ).map((row) => (row.payloadJson as unknown as { seeds: string[] }).seeds);
const seasonStatus = async () =>
  (await prisma.leagueSettings.findUniqueOrThrow({ where: { id: SETTINGS } })).competitionStatus;
const liveChampion = async () => (await loadLeagueStandingsHistory(LEAGUE))!.champion;

/** Puts the league back to how a missed seeding leaves it: the regular season over, finals empty. */
async function loseSeeding({ keepSeeds }: { keepSeeds: boolean }) {
  await prisma.leagueMatchup.updateMany({
    where: { leagueId: LEAGUE, phase: 'FINALS' },
    data: { homeMemberId: null, awayMemberId: null },
  });
  if (!keepSeeds) {
    await prisma.leagueCompetitionAudit.deleteMany({
      where: { leagueId: LEAGUE, eventType: 'FINALS_RESEEDED' },
    });
  }
}

describe('finals when coaches have left the league', () => {
  beforeEach(async () => {
    await seedLeague();
    // A beats B and C beats D, so with everyone in the league the ladder is A, C, D, B.
    setGoals({ [A]: 5, [B]: 1, [C]: 3, [D]: 2 });
  });
  afterAll(removeFixture);

  describe('plays the whole season to COMPLETE through the hourly run', () => {
    it.each([
      {
        left: 'nobody',
        leavers: [] as string[],
        seeds: [A, C, D, B],
        played: [
          ['SF_1_V_4', A, B, A],
          ['SF_2_V_3', C, D, C],
          ['GF', A, C, A],
        ],
      },
      {
        // C has the best team and won its game. It still ranks last, and its opponent goes through.
        left: 'one coach, whose team has the most goals',
        leavers: [C],
        seeds: [A, D, B, C],
        played: [
          ['SF_1_V_4', A, C, A],
          ['SF_2_V_3', D, B, D],
          ['GF', A, D, A],
        ],
      },
      {
        left: 'two coaches',
        leavers: [C, D],
        seeds: [A, B, C, D],
        played: [
          ['SF_1_V_4', A, D, A],
          ['SF_2_V_3', B, C, B],
          ['GF', A, B, A],
        ],
      },
      {
        // B meets C with neither in the league, so the higher seed goes through to lose to A.
        left: 'everyone but one',
        leavers: [B, C, D],
        seeds: [A, C, D, B],
        played: [
          ['SF_1_V_4', A, B, A],
          ['SF_2_V_3', C, D, null],
          ['GF', A, C, A],
        ],
      },
    ])('when $left left', async ({ leavers, seeds, played }) => {
      if (leavers.length > 0) setGoals({ [A]: 5, [B]: 1, [C]: 9, [D]: 2 });
      for (const memberId of leavers) await leave(memberId);

      for (const round of [1, 2, 3]) {
        await expect(hourlyRun(during(round))).resolves.toMatchObject({ failedLeagueIds: [] });
      }

      expect(await bracket()).toEqual(played);
      expect((await seedings())[0]).toEqual(seeds);
      expect(await seasonStatus()).toBe('COMPLETE');
      expect(await liveChampion()).toEqual({ outcome: 'GRAND_FINAL_WINNER', memberId: A });
    });
  });

  it('ranks a team that left before the draft last, and starts the next season', async () => {
    await dropSquad(D);
    await leave(D);
    for (const round of [1, 2, 3]) await hourlyRun(during(round));

    expect((await seedings())[0]).toEqual([A, C, B, D]);
    expect(await seasonStatus()).toBe('COMPLETE');

    await startNextSeason({
      leagueId: LEAGUE,
      userId: userOf(A),
      fromSeasonId: SEASON,
      now: new Date('2026-12-22T00:00:00.000Z'),
    });
    const { seasons, teams } = await loadPastSeasons(LEAGUE, userOf(A));
    expect(seasons[0]?.result?.champion).toEqual({ outcome: 'GRAND_FINAL_WINNER', memberId: A });
    expect(seasons[0]?.result?.finals[0]).toMatchObject({ awayMemberId: D, forfeit: 'away' });
    expect(teams[D]?.teamName).toBe('Deleted team');
  });

  it('names a finalist who left on the bracket and the matchup page, with no players', async () => {
    await leave(C);
    await hourlyRun(during(1));

    const card = async () =>
      (await loadLeagueMatchupReadModel({
        leagueId: LEAGUE,
        userId: userOf(A),
        round: 2,
        canManage: false,
      }))!.matchups[0]!;
    // Before the round is scored, the team already has no score that could look like a lead.
    await prisma.leagueLineup.create({
      data: {
        leagueId: LEAGUE,
        seasonId: SEASON,
        memberId: C,
        round: 2,
        players: { create: { playerId: playerOf(C), slot: 'MID', slotIndex: 0 } },
      },
    });
    expect(await card()).toMatchObject({
      status: 'LIVE',
      awayMember: { teamName: 'Deleted team', players: [] },
      categoryRows: [{ category: 'goals', awayValue: null }],
    });

    await hourlyRun(during(2));

    expect(await card()).toMatchObject({
      status: 'FINAL',
      forfeit: 'away',
      winnerMemberId: A,
      awayMember: { teamName: 'Deleted team', players: [] },
    });
    const history = await loadLeagueStandingsHistory(LEAGUE);
    expect(history!.finalsMatchups?.[0]).toMatchObject({
      homeTeamName: 'Team A',
      awayTeamName: 'Deleted team',
      winnerMemberId: A,
    });
  });

  it('changes nothing when the run is repeated', async () => {
    await leave(C);
    await hourlyRun(during(2));
    const before = { finals: await finals(), seedings: await seedings() };
    expect(before.finals[2]).toMatchObject({ homeMemberId: A, awayMemberId: D });

    await hourlyRun(during(2));

    expect({ finals: await finals(), seedings: await seedings() }).toEqual(before);
  });

  describe('a league whose finals were never seeded', () => {
    it('is seeded, scored and completed by the next run', async () => {
      await hourlyRun(during(1));
      await loseSeeding({ keepSeeds: false });

      await expect(hourlyRun(during(3))).resolves.toMatchObject({
        failedLeagueIds: [],
        stalledRounds: [],
      });

      expect(await bracket()).toEqual([
        ['SF_1_V_4', A, B, A],
        ['SF_2_V_3', C, D, C],
        ['GF', A, C, A],
      ]);
      expect(await seasonStatus()).toBe('COMPLETE');
    });

    it('is seeded from the frozen seeds when there are any, not the ladder now', async () => {
      await hourlyRun(during(1));
      await loseSeeding({ keepSeeds: true });
      // D now beats C, so the ladder is A, D, C, B.
      setGoals({ [A]: 5, [B]: 1, [C]: 2, [D]: 3 });
      await scoreRound(1);
      await loseSeeding({ keepSeeds: true });

      await scoreRound(2);

      expect((await bracket()).slice(0, 2)).toMatchObject([
        ['SF_1_V_4', A, B, A],
        ['SF_2_V_3', C, D, D],
      ]);
    });

    it('waits while a regular round is not final', async () => {
      await hourlyRun(during(1));
      await loseSeeding({ keepSeeds: false });
      await addRound(4, 'REGULAR', [{ homeMemberId: A, awayMemberId: C }]);

      await expect(scoreRound(2)).resolves.toMatchObject({ status: 'SCHEDULED', recalculated: 0 });

      expect(await bracket()).toEqual(EMPTY_BRACKET);
      expect(await seedings()).toEqual([]);
    });

    it('waits while a final regular round has a result being scored again', async () => {
      await hourlyRun(during(1));
      await loseSeeding({ keepSeeds: false });
      const game = { leagueId: LEAGUE, round: 1, homeMemberId: C };
      await prisma.leagueMatchup.updateMany({ where: game, data: { status: 'LIVE' } });
      await prisma.leagueMatchupScore.updateMany({
        where: { matchup: game },
        data: { status: 'LIVE' },
      });

      await scoreRound(2);
      expect(await bracket()).toEqual(EMPTY_BRACKET);

      // The same run scores the regular round first, then the finals.
      await hourlyRun(during(3));
      expect(await seedings()).toMatchObject([
        [A, C, D, B],
        [A, C, D, B],
      ]);
      expect(await seasonStatus()).toBe('COMPLETE');
    });
  });

  describe('a finalist who leaves once the finals are under way', () => {
    beforeEach(() => hourlyRun(during(1)));

    it('keeps the seed and gives the opponent a walkover', async () => {
      setGoals({ [A]: 5, [B]: 1, [C]: 9, [D]: 2 });
      await leave(C);
      await hourlyRun(during(3));

      expect(await bracket()).toEqual([
        ['SF_1_V_4', A, B, A],
        ['SF_2_V_3', C, D, D],
        ['GF', A, D, A],
      ]);
    });

    it('does not lose a final that was already final', async () => {
      await hourlyRun(during(2));
      await leave(C);
      await scoreRound(2);

      expect((await bracket())[1]).toEqual(['SF_2_V_3', C, D, C]);
    });

    it('goes out to a lower seed still in the league when neither has a team', async () => {
      await leave(C);
      await dropSquad(D);
      await hourlyRun(during(2));

      expect((await bracket()).slice(1)).toEqual([
        ['SF_2_V_3', C, D, null],
        ['GF', A, D, null],
      ]);
      // D leaving later does not send the semi-final back to C.
      await leave(D);
      await expect(hourlyRun(during(3))).resolves.toMatchObject({ failedLeagueIds: [] });
      await scoreRound(1);
      expect(await liveChampion()).toEqual({ outcome: 'GRAND_FINAL_WINNER', memberId: A });
    });
  });

  describe('a Grand Final neither team can play', () => {
    // A is the higher seed and C the lower.
    beforeEach(() => hourlyRun(during(2)));

    it.each<[string, string[], string[], string]>([
      ['the higher seed, when both are still in the league', [], [A, C], A],
      ['the higher seed, when both have left', [A, C], [], A],
      ['the lower seed, when only the higher one has left', [A], [C], C],
      ['the higher seed, when only the lower one has left', [C], [A], A],
    ])('goes to %s', async (_label, leavers, dropped, premier) => {
      for (const memberId of dropped) await dropSquad(memberId);
      for (const memberId of leavers) await leave(memberId);
      await hourlyRun(during(3));

      expect((await bracket())[2]).toEqual(['GF', A, C, null]);
      expect(await seasonStatus()).toBe('COMPLETE');
      const champion = { outcome: 'GRAND_FINAL_FORFEITED', memberId: premier };
      expect(await liveChampion()).toEqual(champion);

      // The premier leaving after the season does not change who it was.
      await leave(premier);
      expect(await liveChampion()).toEqual(champion);

      const { ownerId } = await prisma.league.findUniqueOrThrow({ where: { id: LEAGUE } });
      await startNextSeason({
        leagueId: LEAGUE,
        userId: ownerId,
        fromSeasonId: SEASON,
        now: new Date(Date.now() + 365 * DAY_MS),
      });
      const { seasons } = await loadPastSeasons(LEAGUE, ownerId);
      expect(seasons[0]?.result?.champion).toEqual(champion);
    });
  });
});
