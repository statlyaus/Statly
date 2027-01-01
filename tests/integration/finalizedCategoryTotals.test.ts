/**
 * The standings tie-break total is read by picking one category out of each stored score in SQL. It
 * must equal the total worked out from the whole stored rows, whatever a row holds, and must never
 * count another league, season, fixture version, phase or unfinished score.
 */
import type { Prisma } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { prisma } from '@/lib/prisma';
import {
  aggregateFinalizedCategoryTotals,
  loadFinalizedCategoryTotals,
  type FinalizedCategoryScope,
} from '@/server/leagues/matchupReadModel';

import {
  buildTeamCategoryProfile,
  loadTeamCategoryProfile,
} from '@/server/leagues/teamCategoryProfile';

import { deleteLeagueFixtures } from './helpers/deleteLeagueFixtures';

const P = 'int-category-totals';
const LEAGUES = [`${P}-one`, `${P}-two`];
const membersOf = (leagueId: string) => ['a', 'b', 'c'].map((key) => `${leagueId}-${key}`);
const seasonOf = (leagueId: string, year = 2026) => `${leagueId}-${year}`;

const removeFixture = () =>
  deleteLeagueFixtures(prisma, {
    leagueIds: LEAGUES,
    playerIds: [],
    settingsIds: LEAGUES.map((id) => `${id}-settings`),
    userIds: LEAGUES.flatMap(membersOf),
  });

const row = (category: string, homeValue: unknown, homeRatio?: unknown) => ({
  category,
  homeValue,
  awayValue: 1,
  winner: 'home',
  direction: 'HIGH_WINS',
  ...(homeRatio === undefined ? {} : { homeRatio }),
});
const efficiency = (numerator: unknown, denominator: unknown) =>
  row('disposalEffPct', 70, { numerator, denominator });

/** One stored score per round for the first team. */
const STORED: unknown[] = [
  [row('goals', 5), efficiency(30, 40), row('tackles', 9)],
  [row('tackles', 4), efficiency(10, 60), row('goals', 7)],
  [row('goals', null), row('disposalEffPct', null)],
  [row('goals', '3'), efficiency('30', 40)],
  [row('goals', 'none'), efficiency(5, null)],
  [row('goals', 0.1), efficiency(0.5, 1.5)],
  [row('goals', 0.2)],
  [row('goals', true)],
  [{ category: 'goals' }, { category: 'disposalEffPct', homeRatio: [] }],
  // The first row of a repeated category counts, as it did.
  [row('goals', 2), row('goals', 100)],
  [null, 'goals', 4, [row('goals', 100)], { homeValue: 100 }, row('unknown', 100)],
  [],
  {},
  row('goals', 100),
  JSON.stringify([row('goals', 100)]),
  { rows: [row('goals', 100)] },
  7,
];

async function addScore(input: {
  leagueId: string;
  memberId: string;
  round: number;
  categoriesJson: unknown;
  seasonId?: string;
  fixtureVersion?: number;
  phase?: 'REGULAR' | 'FINALS';
  status?: 'FINAL' | 'LIVE';
}) {
  const { leagueId, memberId, round } = input;
  const matchup = await prisma.leagueMatchup.create({
    data: {
      leagueId,
      round,
      fixtureVersion: input.fixtureVersion ?? 2,
      phase: input.phase ?? 'REGULAR',
      homeMemberId: memberId,
      status: input.status ?? 'FINAL',
    },
  });
  await prisma.leagueMatchupScore.create({
    data: {
      leagueId,
      seasonId: input.seasonId ?? seasonOf(leagueId),
      matchupId: matchup.id,
      memberId,
      round,
      categoriesJson: input.categoriesJson as Prisma.InputJsonValue,
      status: input.status ?? 'FINAL',
    },
  });
}

/** What the pages did before: read every stored score whole, then total one category. */
async function totalsFromWholeRows({ category, ...scope }: FinalizedCategoryScope) {
  const scores = await prisma.leagueMatchupScore.findMany({
    where: {
      leagueId: scope.leagueId,
      seasonId: scope.seasonId,
      status: 'FINAL',
      matchup: { fixtureVersion: scope.fixtureVersion, phase: 'REGULAR' },
    },
    select: { memberId: true, categoriesJson: true },
    orderBy: [{ round: 'asc' }, { id: 'asc' }],
  });
  return aggregateFinalizedCategoryTotals(scores, category);
}

const scope = (
  leagueId: string,
  category: FinalizedCategoryScope['category']
): FinalizedCategoryScope => ({
  leagueId,
  seasonId: seasonOf(leagueId),
  fixtureVersion: 2,
  category,
});

describe('loadFinalizedCategoryTotals', () => {
  beforeAll(async () => {
    await removeFixture();
    for (const leagueId of LEAGUES) {
      const members = membersOf(leagueId);
      await prisma.user.createMany({
        data: members.map((id) => ({
          id,
          email: `${id}@statly.local`,
          passwordHash: 'x',
          displayName: id,
        })),
      });
      await prisma.leagueSettings.create({
        data: {
          id: `${leagueId}-settings`,
          rosterSize: 1,
          benchSize: 0,
          maxTeams: 4,
          pickSeconds: 120,
          draftType: 'SNAKE',
          timeZone: 'Australia/Melbourne',
        },
      });
      await prisma.league.create({
        data: {
          id: leagueId,
          name: leagueId,
          inviteCode: leagueId,
          ownerId: members[0],
          settingsId: `${leagueId}-settings`,
          categoriesJson: ['goals'],
        },
      });
      for (const year of [2025, 2026]) {
        await prisma.leagueSeason.create({
          data: { id: seasonOf(leagueId, year), leagueId, label: `${year}`, year },
        });
      }
      await prisma.leagueMember.createMany({
        data: members.map((id) => ({ id, leagueId, userId: id, role: 'MANAGER', teamName: id })),
      });
    }

    const [one, two] = LEAGUES;
    const [first, second] = membersOf(one);
    for (const [index, categoriesJson] of STORED.entries()) {
      await addScore({ leagueId: one, memberId: first, round: index + 1, categoriesJson });
    }
    await addScore({
      leagueId: one,
      memberId: second,
      round: 1,
      categoriesJson: [row('goals', 6), efficiency(0, 0)],
    });

    const uncounted = { memberId: second, categoriesJson: [row('goals', 1000), efficiency(1, 1)] };
    await addScore({ ...uncounted, leagueId: one, round: 2, fixtureVersion: 1 });
    await addScore({ ...uncounted, leagueId: one, round: 3, phase: 'FINALS' });
    await addScore({ ...uncounted, leagueId: one, round: 4, status: 'LIVE' });
    await addScore({ ...uncounted, leagueId: one, round: 5, seasonId: seasonOf(one, 2025) });
    await addScore({
      leagueId: two,
      memberId: membersOf(two)[0],
      round: 1,
      categoriesJson: [row('goals', 11), efficiency(1, 4)],
    });
  }, 60_000);
  afterAll(removeFixture);

  it.each(['goals', 'tackles', 'disposalEffPct', 'marks'] as const)(
    'matches the total from the whole stored rows for %s',
    async (category) => {
      const input = scope(LEAGUES[0], category);
      const totals = await loadFinalizedCategoryTotals(prisma, [input]);

      expect(totals).toEqual(await totalsFromWholeRows(input));
      // A team with no final score has no entry, which the ladder reads as 0.
      expect([...totals.keys()].sort()).toEqual(membersOf(LEAGUES[0]).slice(0, 2));
    }
  );

  it('gives the team category profile the same figures as the whole stored rows', async () => {
    const [one] = LEAGUES;
    const categories = ['goals', 'tackles', 'disposalEffPct'] as const;
    await prisma.league.update({ where: { id: one }, data: { categoriesJson: [...categories] } });
    await prisma.leagueSettings.update({
      where: { id: `${one}-settings` },
      data: { competitionRulesVersion: 2 },
    });
    await prisma.league.update({ where: { id: one }, data: { activeSeasonId: seasonOf(one) } });
    const scores = await prisma.leagueMatchupScore.findMany({
      where: {
        leagueId: one,
        seasonId: seasonOf(one),
        status: 'FINAL',
        matchup: { fixtureVersion: 2, phase: 'REGULAR' },
      },
      select: { memberId: true, categoriesJson: true },
    });
    const [viewer] = membersOf(one);
    const firstRowPerCategory = scores.map(({ memberId, categoriesJson }) => ({
      memberId,
      // A repeated category counts once here too, as it does on the ladder.
      categoriesJson: Array.isArray(categoriesJson)
        ? categoriesJson.filter(
            (entry, index, rows) =>
              rows.findIndex((other) => Object(other).category === Object(entry).category) === index
          )
        : categoriesJson,
    }));

    const profile = await loadTeamCategoryProfile({ leagueId: one, viewerUserId: viewer });

    expect(profile?.roundsPlayed).toBe(STORED.length);
    expect(profile).toEqual(
      buildTeamCategoryProfile({
        viewerMemberId: viewer,
        members: membersOf(one).map((id) => ({ id, teamName: id })),
        categories,
        categoryDirections: {},
        finalizedScores: firstRowPerCategory,
      })
    );
  });

  it('counts only the asked season, fixture version, phase and final scores', async () => {
    const [one] = LEAGUES;
    const second = membersOf(one)[1];

    expect((await loadFinalizedCategoryTotals(prisma, [scope(one, 'goals')])).get(second)).toBe(6);
    // No season denominator: the team has no value, not 0.
    expect(
      (await loadFinalizedCategoryTotals(prisma, [scope(one, 'disposalEffPct')])).get(second)
    ).toBeNull();
  });

  it('totals each league by its own category, and a league asked for twice once', async () => {
    const [one, two] = LEAGUES;
    const totals = await loadFinalizedCategoryTotals(prisma, [
      scope(one, 'goals'),
      scope(one, 'goals'),
      scope(two, 'disposalEffPct'),
    ]);

    expect(totals.get(membersOf(one)[1])).toBe(6);
    expect(totals.get(membersOf(two)[0])).toBe(25);
    await expect(loadFinalizedCategoryTotals(prisma, [])).resolves.toEqual(new Map());
  });
});
