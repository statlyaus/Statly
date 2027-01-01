import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { prisma } from '@/lib/prisma';
import {
  saveCompetitionFixture,
  swapCompetitionFixtureTeams,
} from '@/server/leagues/competitionService';

import { deleteLeagueFixtures } from './helpers/deleteLeagueFixtures';

const P = 'int-swap-fixture';
const LEAGUE = `${P}-league`;
const SEASON = `${P}-season`;
const SETTINGS = `${P}-settings`;
const TEAMS = ['cats', 'pies', 'dees', 'dogs', 'swans'].map((name) => `${P}-${name}`);
const [CATS, PIES, DEES, DOGS, SWANS] = TEAMS;
const DAY_MS = 24 * 60 * 60 * 1000;

const removeFixture = () =>
  deleteLeagueFixtures(prisma, {
    leagueIds: [LEAGUE],
    playerIds: [],
    settingsIds: [SETTINGS],
    userIds: TEAMS,
  });

/** One full round: Cats v Pies, Dees v Dogs, and Swans on the bye. */
async function seedRound(startsAt: Date, status: 'SCHEDULED' | 'FINAL' = 'SCHEDULED') {
  await removeFixture();
  await prisma.user.createMany({
    data: TEAMS.map((id) => ({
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
      maxTeams: 8,
      pickSeconds: 60,
      draftType: 'SNAKE',
      pickOrder: 'MANUAL',
      waiverRule: 'ROLLING',
      timeZone: 'Australia/Melbourne',
      positionLimitsJson: {},
      competitionRulesVersion: 1,
    },
  });
  await prisma.league.create({
    data: {
      id: LEAGUE,
      name: 'Swap',
      inviteCode: 'INTSWAPF',
      ownerId: CATS,
      settingsId: SETTINGS,
      categoriesJson: ['goals'],
    },
  });
  await prisma.leagueSeason.create({
    data: { id: SEASON, leagueId: LEAGUE, label: '2027 season', year: 2027 },
  });
  await prisma.league.update({ where: { id: LEAGUE }, data: { activeSeasonId: SEASON } });
  await prisma.leagueMember.createMany({
    data: TEAMS.map((id, index) => ({
      id,
      leagueId: LEAGUE,
      userId: id,
      role: index === 0 ? ('OWNER' as const) : ('MANAGER' as const),
      teamName: id.slice(P.length + 1),
    })),
  });
  const round = await prisma.leagueCompetitionRound.create({
    data: { leagueId: LEAGUE, seasonId: SEASON, fixtureVersion: 1, round: 1, status, startsAt },
  });
  const shared = {
    leagueId: LEAGUE,
    fixtureVersion: 1,
    round: 1,
    competitionRoundId: round.id,
    startsAt,
  };
  await prisma.leagueMatchup.createMany({
    data: [
      { ...shared, id: `${P}-1`, homeMemberId: CATS, awayMemberId: PIES },
      { ...shared, id: `${P}-2`, homeMemberId: DEES, awayMemberId: DOGS },
      { ...shared, id: `${P}-bye`, byeMemberId: SWANS },
    ],
  });
}

const pairings = async () =>
  (
    await prisma.leagueMatchup.findMany({ where: { leagueId: LEAGUE }, orderBy: { id: 'asc' } })
  ).map(
    ({ homeMemberId, awayMemberId, byeMemberId }) => byeMemberId ?? [homeMemberId, awayMemberId]
  );

const swap = (outgoingMemberId: string, incomingMemberId: string) =>
  swapCompetitionFixtureTeams({
    leagueId: LEAGUE,
    round: 1,
    actorMemberId: CATS,
    matchupId: `${P}-1`,
    outgoingMemberId,
    incomingMemberId,
  });

describe('swapping two teams in a full round', () => {
  beforeEach(() => seedRound(new Date(Date.now() + DAY_MS)));
  afterAll(removeFixture);

  it('exchanges them in both fixtures, or with the bye, and records each change', async () => {
    expect(await swap(CATS, DOGS)).toEqual({ ok: true });
    expect(await pairings()).toEqual([[DOGS, PIES], [DEES, CATS], SWANS]);

    expect(await swap(PIES, SWANS)).toEqual({ ok: true });
    expect(await pairings()).toEqual([[DOGS, SWANS], [DEES, CATS], PIES]);

    expect(
      await prisma.leagueCompetitionAudit.count({
        where: { leagueId: LEAGUE, eventType: 'FIXTURE_EDITED', actorMemberId: CATS },
      })
    ).toBe(4);
  });

  it('changes nothing when the round has moved on since the page loaded', async () => {
    expect(await swap(DEES, DOGS)).toMatchObject({ ok: false });
    expect(await pairings()).toEqual([[CATS, PIES], [DEES, DOGS], SWANS]);
  });

  it.each([
    ['has started', new Date(Date.now() - 1000), 'SCHEDULED'],
    ['is final', new Date(Date.now() - DAY_MS), 'FINAL'],
  ] as const)('is refused once the round %s', async (_label, startsAt, status) => {
    await seedRound(startsAt, status);

    expect(await swap(CATS, DOGS)).toMatchObject({ ok: false });
    expect(await pairings()).toEqual([[CATS, PIES], [DEES, DOGS], SWANS]);
  });

  it('names the fixture in the way when a team is saved into a second one', async () => {
    const save = (homeMemberId: string) =>
      saveCompetitionFixture({
        leagueId: LEAGUE,
        round: 1,
        actorMemberId: CATS,
        fixture: { matchupId: `${P}-1`, homeMemberId, awayMemberId: PIES },
      });

    expect(await save(DOGS)).toEqual({
      ok: false,
      error: 'dees v dogs is already set for Round 1.',
    });
    expect(await save(SWANS)).toEqual({
      ok: false,
      error: 'swans already has the bye in Round 1.',
    });
  });
});
