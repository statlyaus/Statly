/**
 * A season's final result is frozen when its league starts the next one, because the settings, names
 * and memberships that decide a ladder all change afterwards. Every season here is scored and rolled
 * over through the real code; only the draft row and the fixture are written directly.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/firebaseAdmin', () => ({
  adminAuth: { deleteUser: vi.fn() },
  firebaseAdminIsDisabled: () => true,
}));

type Stats = { goals: number; tackles: number };
const provider = vi.hoisted(() => ({
  aflRound: 0,
  statsByPlayer: {} as Record<string, { goals: number; tackles: number }>,
}));
vi.mock('@/server/etl/etlRoundData', () => ({
  getRoundMatches: vi.fn().mockResolvedValue([]),
  getRoundMatchesResult: vi.fn(() =>
    Promise.resolve({
      ok: true,
      matches: [{ match_uid: 'afl-1', status: 'final', home_team: 'GWS', away_team: 'Geelong' }],
    })
  ),
  getRoundPlayerStatsResult: vi.fn(() =>
    Promise.resolve({
      ok: true,
      stats: Object.entries(provider.statsByPlayer).map(([playerId, stats]) => ({
        player_uid: playerId,
        round_number: provider.aflRound,
        status: 'final',
        stats: { minutes: 80, ...stats },
      })),
    })
  ),
}));

import { prisma } from '@/lib/prisma';
import { deleteAccountForUser } from '@/server/account/deleteAccount';
import { recalculateLeagueRoundMatchups } from '@/server/leagues/matchupReadModel';
import { loadPastSeasons, PastSeasonsForbiddenError } from '@/server/leagues/pastSeasons';
import { loadLeagueStandingsHistory } from '@/server/leagues/standingsHistoryLoader';
import { startNextSeason } from '@/server/leagues/startNextSeason';

import { deleteLeagueFixtures } from './helpers/deleteLeagueFixtures';

const P = 'int-past-seasons';
const LEAGUE = `${P}-league`;
const SETTINGS = `${P}-settings`;
const SEASON_2026 = `${P}-2026`;
const [A, B, C, D] = ['a', 'b', 'c', 'd'].map((key) => `${P}-m-${key}`) as [
  string,
  string,
  string,
  string,
];
const MEMBERS = [A, B, C, D];
const userOf = (memberId: string) => `${memberId}-user`;
const playerOf = (memberId: string) => `${memberId}-player`;
const nameOf = (memberId: string) => `Original ${memberId.slice(-1).toUpperCase()}`;
const OUTSIDER = `${P}-outsider`;
const OWNER = userOf(A);
const NOW = new Date('2026-12-22T00:00:00.000Z');

const removeFixture = () =>
  deleteLeagueFixtures(prisma, {
    leagueIds: [LEAGUE],
    playerIds: MEMBERS.map(playerOf),
    settingsIds: [SETTINGS],
    userIds: [...MEMBERS.map(userOf), OUTSIDER],
  });

async function seedLeague(): Promise<void> {
  await removeFixture();
  await prisma.user.createMany({
    data: [...MEMBERS.map(userOf), OUTSIDER].map((id) => ({
      id,
      email: `${id}@statly.local`,
      passwordHash: 'x',
      displayName: id,
    })),
  });
  await prisma.player.createMany({
    data: MEMBERS.map((id) => ({
      id: playerOf(id),
      name: playerOf(id),
      club: 'GWS',
      position: 'MID',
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
      timeZone: 'Australia/Melbourne',
      scoringMode: 'H2H_MOST_CATEGORIES',
    },
  });
  await prisma.league.create({
    data: {
      id: LEAGUE,
      name: 'Past seasons',
      inviteCode: 'INTPAST',
      ownerId: OWNER,
      settingsId: SETTINGS,
      categoriesJson: ['goals', 'tackles'],
    },
  });
  await prisma.leagueSeason.create({
    data: { id: SEASON_2026, leagueId: LEAGUE, label: '2026 season', year: 2026 },
  });
  await prisma.league.update({ where: { id: LEAGUE }, data: { activeSeasonId: SEASON_2026 } });
  await prisma.leagueMember.createMany({
    data: MEMBERS.map((id, index) => ({
      id,
      leagueId: LEAGUE,
      userId: userOf(id),
      role: index === 0 ? ('OWNER' as const) : ('MANAGER' as const),
      teamName: nameOf(id),
      draftSlot: index + 1,
    })),
  });
}

const REGULAR = {
  round: 1,
  matchups: [
    { home: A, away: B },
    { home: C, away: D },
  ],
};
const FINALS = [
  { round: 2, matchups: [{ bracketKey: 'SF_1_V_4' }, { bracketKey: 'SF_2_V_3' }] },
  { round: 3, matchups: [{ bracketKey: 'GF' }] },
];

/** A drafted, published season: one regular round, then semi-finals and a Grand Final if it has them. */
async function publishSeason(seasonId: string, fixtureVersion: number, finalsTeams: 0 | 4) {
  await prisma.leagueSettings.update({
    where: { id: SETTINGS },
    data: {
      competitionRulesVersion: fixtureVersion,
      competitionStatus: 'ACTIVE',
      competitionRulesJson: {
        finalsTeams,
        regularSeasonRounds: 1,
        standingsTieBreakCategory: 'goals',
      },
    },
  });
  await prisma.draft.create({
    data: { leagueId: LEAGUE, seasonId, status: 'COMPLETED', totalPicks: 4 },
  });
  const rounds = [
    { ...REGULAR, phase: 'REGULAR' as const },
    ...(finalsTeams ? FINALS.map((round) => ({ ...round, phase: 'FINALS' as const })) : []),
  ];
  for (const { round, phase, matchups } of rounds) {
    const { id: competitionRoundId } = await prisma.leagueCompetitionRound.create({
      data: {
        leagueId: LEAGUE,
        seasonId,
        fixtureVersion,
        round,
        aflRound: round + 4,
        phase,
        status: 'SCHEDULED',
      },
    });
    for (const matchup of matchups) {
      await prisma.leagueMatchup.create({
        data: {
          leagueId: LEAGUE,
          round,
          fixtureVersion,
          competitionRoundId,
          phase,
          ...('bracketKey' in matchup
            ? { bracketKey: matchup.bracketKey }
            : { homeMemberId: matchup.home, awayMemberId: matchup.away }),
        },
      });
    }
    for (const memberId of MEMBERS) {
      await prisma.leagueLineup.create({
        data: {
          leagueId: LEAGUE,
          seasonId,
          memberId,
          round,
          players: { create: { playerId: playerOf(memberId), slot: 'MID', slotIndex: 0 } },
        },
      });
    }
  }
}

/** Scores a round from each team's [goals, tackles]. */
async function score(round: number, statsByMember: Record<string, [number, number]>) {
  provider.aflRound = round + 4;
  provider.statsByPlayer = Object.fromEntries(
    Object.entries(statsByMember).map(([memberId, [goals, tackles]]): [string, Stats] => [
      playerOf(memberId),
      { goals, tackles },
    ])
  );
  await expect(
    recalculateLeagueRoundMatchups({ leagueId: LEAGUE, round, actorMemberId: A })
  ).resolves.toMatchObject({ status: 'FINAL' });
}

// A and C win. Goals, the tie-break, order the winners A, C and the losers D, B. On tackles, or with
// low goals winning, the order would be different.
const ROUND_ONE: Record<string, [number, number]> = {
  [A]: [5, 4],
  [B]: [1, 3],
  [C]: [3, 9],
  [D]: [2, 1],
};
const LADDER_2026 = [A, C, D, B];
const HIGHER_SEEDS_WIN: Record<string, [number, number]> = {
  [A]: [5, 5],
  [B]: [1, 1],
  [C]: [4, 4],
  [D]: [2, 2],
};
/** Level on categories: one each. */
const LEVEL = (left: string, right: string): Record<string, [number, number]> => ({
  ...HIGHER_SEEDS_WIN,
  [left]: [5, 1],
  [right]: [1, 5],
});

const activeSeasonId = async () =>
  (await prisma.league.findUniqueOrThrow({ where: { id: LEAGUE } })).activeSeasonId!;
const rollOver = async (now = NOW) =>
  startNextSeason({
    leagueId: LEAGUE,
    userId: OWNER,
    fromSeasonId: await activeSeasonId(),
    now,
  });
const storedResult = async (id = SEASON_2026) =>
  (await prisma.leagueSeason.findUniqueOrThrow({ where: { id } })).finalResultJson;
const pastSeasons = (userId = OWNER) => loadPastSeasons(LEAGUE, userId);
const live = async () => (await loadLeagueStandingsHistory(LEAGUE))!;
const settingsStatus = async () =>
  (await prisma.leagueSettings.findUniqueOrThrow({ where: { id: SETTINGS } })).competitionStatus;

describe('past seasons', () => {
  beforeEach(seedLeague);

  afterAll(async () => {
    await removeFixture();
    await prisma.$disconnect();
  });

  it('keeps the order, numbers and champion through every later change, and no old names', async () => {
    await publishSeason(SEASON_2026, 1, 4);
    await score(1, ROUND_ONE);
    await score(2, HIGHER_SEEDS_WIN);
    await score(3, HIGHER_SEEDS_WIN);
    expect(await settingsStatus()).toBe('COMPLETE');
    const liveBefore = await live();
    expect(liveBefore.hasPastSeasons).toBe(false);
    expect(liveBefore.teams.map((team) => team.memberId)).toEqual(LADDER_2026);
    expect(await storedResult()).toBeNull();

    await rollOver();

    const row = (memberId: string, won: boolean, categories: [number, number], goals: number) => ({
      memberId,
      wins: won ? 1 : 0,
      losses: won ? 0 : 1,
      draws: 0,
      categoryWins: categories[0],
      categoryLosses: categories[1],
      categoryDraws: 0,
      pointsFor: expect.any(Number),
      pointsAgainst: expect.any(Number),
      tieBreakCategoryTotal: goals,
    });
    const final = (round: number, bracketKey: string, home: string, away: string) => ({
      round,
      bracketKey,
      status: 'FINAL',
      homeMemberId: home,
      awayMemberId: away,
      homeCategoryWins: 2,
      awayCategoryWins: 0,
      drawnCategories: 0,
      winnerMemberId: home,
    });
    const stored = await storedResult();
    expect(stored).toEqual({
      version: 1,
      rules: {
        categories: ['goals', 'tackles'],
        categoryDirections: { goals: 'HIGH_WINS', tackles: 'HIGH_WINS' },
        standingsTieBreakCategory: 'goals',
        finalsTeams: 4,
        regularSeasonRounds: 1,
        scoringMode: 'H2H_MOST_CATEGORIES',
        leagueFormat: 'STANDARD',
        fixtureVersion: 1,
      },
      ladder: [
        row(A, true, [2, 0], 5),
        row(C, true, [2, 0], 3),
        row(D, false, [0, 2], 2),
        row(B, false, [0, 2], 1),
      ],
      finals: expect.arrayContaining([
        final(2, 'SF_1_V_4', A, B),
        final(2, 'SF_2_V_3', C, D),
        final(3, 'GF', A, C),
      ]),
      finalsSeeds: LADDER_2026,
      grandFinalMemberIds: [A, C],
      bloodsuckerMemberId: null,
      champion: { outcome: 'GRAND_FINAL_WINNER', memberId: A },
    });
    const before = await pastSeasons();
    expect(before.seasons).toHaveLength(1);
    expect(before.seasons[0]).toMatchObject({ seasonId: SEASON_2026, label: '2026 season' });
    expect(before.teams[A]).toEqual({ teamName: 'Original A', teamLogoUrl: null });
    expect(before.viewerMemberId).toBe(A);
    expect((await live()).hasPastSeasons).toBe(true);

    // Everything that feeds the ladder, then the people in it.
    await prisma.league.update({
      where: { id: LEAGUE },
      data: { categoriesJson: ['tackles', 'goals', 'inside50s'] },
    });
    await prisma.leagueSettings.update({
      where: { id: SETTINGS },
      data: {
        scoringMode: 'H2H_EACH_CATEGORY',
        leagueFormat: 'NO_LOSERS',
        competitionRulesVersion: 7,
        categoryDirectionsJson: { goals: 'LOW_WINS', tackles: 'LOW_WINS' },
        competitionRulesJson: {
          finalsTeams: 0,
          regularSeasonRounds: 9,
          standingsTieBreakCategory: 'tackles',
        },
      },
    });
    for (const [index, id] of MEMBERS.entries()) {
      await prisma.leagueMember.update({ where: { id }, data: { draftSlot: 4 - index } });
    }
    await prisma.leagueMember.update({ where: { id: D }, data: { teamName: 'Renamed D' } });
    await prisma.leagueMember.update({
      where: { id: B },
      data: { isActive: false, status: 'REMOVED', leftAt: NOW },
    });
    // The champion, who also owns the league.
    await expect(deleteAccountForUser(OWNER)).resolves.toMatchObject({
      prismaOutcome: 'anonymised',
    });

    const after = await pastSeasons(userOf(C));
    expect(after.seasons).toEqual(before.seasons);
    expect(await storedResult()).toEqual(stored);
    expect(after.teams).toEqual({
      [A]: { teamName: 'Deleted team', teamLogoUrl: null },
      [B]: { teamName: 'Original B', teamLogoUrl: null },
      [C]: { teamName: 'Original C', teamLogoUrl: null },
      [D]: { teamName: 'Renamed D', teamLogoUrl: null },
    });
    expect(JSON.stringify([stored, after])).not.toMatch(/Original [AD]/);
    expect(JSON.stringify(stored)).not.toContain('Original');
  }, 60_000);

  describe('a drawn Grand Final', () => {
    const grandFinal = () =>
      prisma.leagueMatchup.findFirstOrThrow({
        where: { leagueId: LEAGUE, bracketKey: 'GF' },
        select: { homeMemberId: true, awayMemberId: true, winnerMemberId: true },
      });

    it('goes to the higher seed when that is the away team', async () => {
      await publishSeason(SEASON_2026, 1, 4);
      await score(1, ROUND_ONE);
      // Fourth seed B upsets A and hosts the Grand Final; second seed C is away.
      await score(2, { ...HIGHER_SEEDS_WIN, [B]: [9, 9] });
      await score(3, LEVEL(B, C));
      expect(await grandFinal()).toEqual({
        homeMemberId: B,
        awayMemberId: C,
        winnerMemberId: null,
      });
      const champion = { outcome: 'HIGHER_SEED', memberId: C };

      const liveHistory = await live();
      expect(liveHistory.champion).toEqual(champion);
      // The draw itself is still a draw everywhere else.
      expect(liveHistory.finalsMatchups?.at(-1)).toMatchObject({ winnerMemberId: null });

      await rollOver();
      expect((await pastSeasons()).seasons[0]?.result?.champion).toEqual(champion);
      expect(await grandFinal()).toMatchObject({ winnerMemberId: null });
    }, 60_000);

    it('uses the seeds the bracket was played from when a re-score has changed the ladder', async () => {
      await publishSeason(SEASON_2026, 1, 4);
      await score(1, ROUND_ONE);
      await score(2, HIGHER_SEEDS_WIN);
      await score(3, LEVEL(A, C));
      await score(1, { ...ROUND_ONE, [C]: [8, 9] });
      const liveHistory = await live();
      expect(liveHistory.teams.map((team) => team.memberId)).toEqual([C, A, D, B]);
      expect(liveHistory.champion).toEqual({ outcome: 'HIGHER_SEED', memberId: A });

      await rollOver();
      const { result } = (await pastSeasons()).seasons[0]!;
      expect(result?.ladder.map((row) => row.memberId)).toEqual([C, A, D, B]);
      expect(result?.champion).toEqual({ outcome: 'HIGHER_SEED', memberId: A });
      expect(await storedResult()).toMatchObject({ finalsSeeds: LADDER_2026 });
    }, 60_000);

    it('names no one when the seeds cannot be read', async () => {
      await publishSeason(SEASON_2026, 1, 4);
      await score(1, ROUND_ONE);
      await score(2, HIGHER_SEEDS_WIN);
      await score(3, LEVEL(A, C));
      await prisma.leagueCompetitionAudit.updateMany({
        where: { leagueId: LEAGUE, eventType: 'FINALS_RESEEDED' },
        data: { payloadJson: { fixtureVersion: 1, seeds: 'lost' } },
      });
      const champion = { outcome: 'GRAND_FINAL_DRAWN', memberId: null };
      expect((await live()).champion).toEqual(champion);

      await rollOver();
      expect((await pastSeasons()).seasons[0]?.result?.champion).toEqual(champion);
    }, 60_000);
  });

  it('names no one when the Grand Final was not played, whoever led the ladder', async () => {
    await publishSeason(SEASON_2026, 1, 4);
    await score(1, ROUND_ONE);
    await score(2, HIGHER_SEEDS_WIN);
    await prisma.leagueSettings.update({
      where: { id: SETTINGS },
      data: { competitionStatus: 'COMPLETE' },
    });
    expect((await live()).champion).toBeNull();

    await rollOver();

    const { result } = (await pastSeasons()).seasons[0]!;
    expect(result?.ladder[0]?.memberId).toBe(A);
    expect(result?.champion).toEqual({ outcome: 'GRAND_FINAL_NOT_PLAYED', memberId: null });
  }, 60_000);

  it('takes the ladder leader when the league has no finals series', async () => {
    await publishSeason(SEASON_2026, 1, 0);
    await score(1, ROUND_ONE);
    await rollOver();

    const { result } = (await pastSeasons()).seasons[0]!;
    expect(result).toMatchObject({
      finals: [],
      champion: { outcome: 'LADDER_LEADER', memberId: A },
    });
  }, 60_000);

  it('keeps a manager who left mid-season where they finished, and the Bloodsucker', async () => {
    await publishSeason(SEASON_2026, 1, 0);
    await score(1, ROUND_ONE);
    await prisma.leagueMember.update({
      where: { id: C },
      data: { isActive: false, status: 'REMOVED', leftAt: NOW },
    });
    await prisma.leagueSettings.update({
      where: { id: SETTINGS },
      data: { leagueFormat: 'BLOODSUCKER', bloodsuckerMemberId: D },
    });
    expect((await live()).teams.map((team) => team.memberId)).toEqual([A, D, B]);

    await rollOver();

    const past = await pastSeasons();
    expect(past.seasons[0]?.result?.ladder.map((row) => row.memberId)).toEqual(LADDER_2026);
    expect(past.teams[C]?.teamName).toBe('Original C');
    expect(await storedResult()).toMatchObject({ bloodsuckerMemberId: D });
  }, 60_000);

  it('lists two past seasons newest first, each with its own result', async () => {
    await publishSeason(SEASON_2026, 1, 0);
    await score(1, ROUND_ONE);
    const { seasonId: season2027 } = await rollOver();
    await publishSeason(season2027, 2, 4);
    await score(1, { ...ROUND_ONE, [C]: [8, 9] });
    await score(2, HIGHER_SEEDS_WIN);
    await score(3, { ...HIGHER_SEEDS_WIN, [C]: [9, 9] });
    const { seasonId: season2028 } = await rollOver(new Date('2027-12-22T00:00:00.000Z'));

    const { seasons } = await pastSeasons();
    expect(
      seasons.map(({ seasonId, label, result }) => ({
        seasonId,
        label,
        ladder: result?.ladder.map((row) => row.memberId),
        champion: result?.champion,
      }))
    ).toEqual([
      {
        seasonId: season2027,
        label: '2027 season',
        ladder: [C, A, D, B],
        champion: { outcome: 'GRAND_FINAL_WINNER', memberId: C },
      },
      {
        seasonId: SEASON_2026,
        label: '2026 season',
        ladder: LADDER_2026,
        champion: { outcome: 'LADDER_LEADER', memberId: A },
      },
    ]);
    expect(seasons.map((season) => season.seasonId)).not.toContain(season2028);
  }, 60_000);

  it('leaves no result behind when the rollover fails', async () => {
    await publishSeason(SEASON_2026, 1, 0);
    await score(1, ROUND_ONE);
    await prisma.leagueSeason.create({
      data: { leagueId: LEAGUE, label: '2027 season', year: 2027 },
    });

    await expect(rollOver()).rejects.toMatchObject({ code: 'SEASON_YEAR_TAKEN' });

    expect(await activeSeasonId()).toBe(SEASON_2026);
    expect(await storedResult()).toBeNull();
  }, 60_000);

  it('refuses anyone who is not an active member', async () => {
    await publishSeason(SEASON_2026, 1, 0);
    await score(1, ROUND_ONE);
    await rollOver();
    await prisma.leagueMember.update({
      where: { id: B },
      data: { isActive: false, status: 'REMOVED', leftAt: NOW },
    });

    await expect(pastSeasons(OUTSIDER)).rejects.toBeInstanceOf(PastSeasonsForbiddenError);
    await expect(pastSeasons(userOf(B))).rejects.toBeInstanceOf(PastSeasonsForbiddenError);
    await expect(loadPastSeasons('no-such-league', OWNER)).rejects.toBeInstanceOf(
      PastSeasonsForbiddenError
    );
    await expect(pastSeasons(userOf(C))).resolves.toMatchObject({ viewerMemberId: C });
  }, 60_000);

  it('gives no result for a season with none recorded or one it cannot read', async () => {
    await publishSeason(SEASON_2026, 1, 0);
    await score(1, ROUND_ONE);
    await rollOver();
    const stored = (await storedResult()) as Record<string, unknown>;
    const setStored = (value: object) =>
      prisma.leagueSeason.update({ where: { id: SEASON_2026 }, data: { finalResultJson: value } });
    const result = async () => (await pastSeasons()).seasons[0]?.result;

    await setStored({ ...stored, version: 2 });
    expect(await result()).toBeNull();
    await setStored({ ...stored, ladder: [] });
    expect(await result()).toBeNull();
    await setStored({ ...stored, champion: { outcome: 'LADDER_LEADER', memberId: null } });
    expect(await result()).toBeNull();
    // The same row reads back once it is whole, so the checks above can fail.
    await setStored(stored);
    expect(await result()).not.toBeNull();

    await prisma.$executeRaw`UPDATE "LeagueSeason" SET "finalResultJson" = NULL WHERE "id" = ${SEASON_2026}`;
    expect(await pastSeasons()).toMatchObject({
      seasons: [{ seasonId: SEASON_2026, label: '2026 season', result: null }],
      teams: {},
    });
  }, 60_000);
});
