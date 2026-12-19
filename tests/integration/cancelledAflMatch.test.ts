/**
 * An AFL game that is cancelled or abandoned without a result never gets a Footywire match page,
 * so its fixture row never turns final and its players never get stat rows. Before this fix that
 * held the fantasy round open for good. Once an operator records the game through the reviewed
 * `record-abandoned` operation, the round finishes in every league format: the game counts as
 * final, its players count as did-not-play (autosubs apply), and a later fixture refresh that
 * still calls the game in progress does not reopen the round. Reads go through the real
 * PostgreSQL readers (`AflMatch`, `PlayerMatchStat`, `AflMatchResult`).
 */
import { Pool } from 'pg';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { prisma } from '@/lib/prisma';
import { recalculateLeagueRoundMatchups } from '@/server/leagues/matchupReadModel';

import { pgFixtureStore } from '../../etl/fixtureStore';
import { recordAbandonedResult } from '../../etl/resultIngest';
import { pgResultStore } from '../../etl/resultStore';

import { deleteLeagueFixtures } from './helpers/deleteLeagueFixtures';

const AFL_SEASON = 2094;
const AFL_ROUND = 5;
const ROUND = 1;
const PLAYED = `${AFL_SEASON}-R${AFL_ROUND}-GEE-HAW`;
const CANCELLED = `${AFL_SEASON}-R${AFL_ROUND}-CAR-COL`;
const LEAGUE = 'int-cx-league';
const SETTINGS = 'int-cx-settings';
const SEASON = 'int-cx-season';
const USERS = ['int-cx-owner', 'int-cx-rival'];
const MEMBERS = ['int-cx-m1', 'int-cx-m2'];

// Stat rows use the Statly player id as the Footywire id, so they reach the player unlinked.
const PLAYERS = [
  { id: 'int-cx-gee', club: 'Geelong', goals: 2, tackles: 3 },
  { id: 'int-cx-car', club: 'Carlton' },
  { id: 'int-cx-sub', club: 'Geelong', goals: 3, tackles: 1 },
  { id: 'int-cx-haw', club: 'Hawthorn', goals: 4, tackles: 2 },
  { id: 'int-cx-col', club: 'Collingwood' },
] as const;

const cancelledFixture = {
  matchUid: CANCELLED,
  season: AFL_SEASON,
  roundNumber: AFL_ROUND,
  homeTeam: 'Carlton',
  awayTeam: 'Collingwood',
  venue: 'M.C.G.',
  startTimeUtc: new Date('2094-04-12T09:30:00.000Z'),
  status: 'in_progress' as const,
  confirmedByeTeamsJson: [],
};

const pool = new Pool({ connectionString: process.env.DATABASE_URL_TEST, max: 2 });

async function removeFixture() {
  await deleteLeagueFixtures(prisma, {
    leagueIds: [LEAGUE],
    playerIds: PLAYERS.map((player) => player.id),
    settingsIds: [SETTINGS],
    userIds: USERS,
  });
  await prisma.aflMatchResult.deleteMany({ where: { season: AFL_SEASON } });
  await prisma.playerMatchStat.deleteMany({ where: { season: AFL_SEASON } });
  await prisma.aflMatch.deleteMany({ where: { season: AFL_SEASON } });
}

async function seed(leagueFormat: 'STANDARD' | 'BLOODSUCKER' | 'NO_LOSERS') {
  await removeFixture();
  await prisma.aflMatch.createMany({
    data: [
      {
        matchUid: PLAYED,
        season: AFL_SEASON,
        roundNumber: AFL_ROUND,
        homeTeam: 'Geelong',
        awayTeam: 'Hawthorn',
        venue: 'M.C.G.',
        startTimeUtc: new Date('2094-04-11T09:30:00.000Z'),
        status: 'final',
        confirmedByeTeamsJson: [],
      },
      cancelledFixture,
    ],
  });
  await prisma.player.createMany({
    data: PLAYERS.map(({ id, club }) => ({ id, name: id, club, position: 'MID' })),
  });
  await prisma.playerMatchStat.createMany({
    data: PLAYERS.flatMap((player) =>
      'goals' in player
        ? [
            {
              matchUid: PLAYED,
              footywirePlayerUid: player.id,
              season: AFL_SEASON,
              roundNumber: AFL_ROUND,
              team: player.club,
              teamAbbr: player.club === 'Geelong' ? 'GEE' : 'HAW',
              opposition: player.club === 'Geelong' ? 'Hawthorn' : 'Geelong',
              oppositionAbbr: player.club === 'Geelong' ? 'HAW' : 'GEE',
              playerName: player.id,
              statsJson: { minutes: 90, goals: player.goals, tackles: player.tackles },
              sourceChecksum: `chk-${player.id}`,
            },
          ]
        : []
    ),
  });
  if (leagueFormat === 'NO_LOSERS') {
    await prisma.aflMatchResult.create({
      data: {
        season: AFL_SEASON,
        round: AFL_ROUND,
        matchId: 'fw-cx-played',
        matchUid: PLAYED,
        homeClub: 'Geelong',
        awayClub: 'Hawthorn',
        homePoints: 100,
        awayPoints: 80,
        margin: 20,
        status: 'FINAL',
        fetchedAt: new Date('2094-04-12T00:00:00.000Z'),
        contentHash: 'hash-cx-played',
      },
    });
  }

  for (const id of USERS) {
    await prisma.user.create({
      data: { id, email: `${id}@statly.local`, passwordHash: 'x', displayName: id },
    });
  }
  await prisma.leagueSettings.create({
    data: {
      id: SETTINGS,
      rosterSize: 3,
      benchSize: 0,
      maxTeams: 2,
      pickSeconds: 120,
      draftType: 'SNAKE',
      pickOrder: 'MANUAL',
      waiverRule: 'ROLLING',
      timeZone: 'Australia/Melbourne',
      locked: false,
      competitionRulesVersion: 1,
      competitionStatus: 'ACTIVE',
      leagueFormat,
      scoringMode: 'H2H_EACH_CATEGORY',
    },
  });
  await prisma.league.create({
    data: {
      id: LEAGUE,
      name: 'Cancelled game',
      inviteCode: 'INTCXGM',
      ownerId: USERS[0],
      settingsId: SETTINGS,
      categoriesJson: ['goals', 'tackles'],
    },
  });
  await prisma.leagueSeason.create({
    data: { id: SEASON, leagueId: LEAGUE, label: `${AFL_SEASON} season`, year: AFL_SEASON },
  });
  await prisma.league.update({ where: { id: LEAGUE }, data: { activeSeasonId: SEASON } });
  const lineups = [
    [
      { playerId: 'int-cx-gee', slot: 'MID', slotIndex: 0 },
      { playerId: 'int-cx-car', slot: 'MID', slotIndex: 1 },
      { playerId: 'int-cx-sub', slot: 'INTERCHANGE', slotIndex: 0 },
    ],
    [
      { playerId: 'int-cx-haw', slot: 'MID', slotIndex: 0 },
      { playerId: 'int-cx-col', slot: 'MID', slotIndex: 1 },
    ],
  ] as const;
  for (const [index, id] of MEMBERS.entries()) {
    await prisma.leagueMember.create({
      data: {
        id,
        leagueId: LEAGUE,
        userId: USERS[index],
        role: index === 0 ? 'OWNER' : 'MANAGER',
        teamName: id,
      },
    });
    await prisma.leagueLineup.create({
      data: {
        leagueId: LEAGUE,
        seasonId: SEASON,
        memberId: id,
        round: ROUND,
        players: { create: lineups[index].map((player) => ({ ...player })) },
      },
    });
  }
  const competitionRound = await prisma.leagueCompetitionRound.create({
    data: {
      leagueId: LEAGUE,
      seasonId: SEASON,
      fixtureVersion: 1,
      round: ROUND,
      aflRound: AFL_ROUND,
      status: 'LOCKED',
      publishedAt: new Date('2094-02-01T00:00:00.000Z'),
    },
  });
  return prisma.leagueMatchup.create({
    data: {
      leagueId: LEAGUE,
      round: ROUND,
      fixtureVersion: 1,
      competitionRoundId: competitionRound.id,
      homeMemberId: MEMBERS[0],
      awayMemberId: MEMBERS[1],
    },
  });
}

const recordCancellation = () =>
  recordAbandonedResult(
    { season: AFL_SEASON, round: AFL_ROUND, homeTeam: 'Carlton', awayTeam: 'Collingwood' },
    { store: pgResultStore(pool), fetchedAt: new Date('2094-04-13T00:00:00.000Z') }
  );

afterAll(async () => {
  await removeFixture();
  await pool.end();
});

describe.each(['STANDARD', 'BLOODSUCKER', 'NO_LOSERS'] as const)(
  'a %s round with a cancelled AFL game',
  (leagueFormat) => {
    let matchupId: string;

    beforeEach(async () => {
      matchupId = (await seed(leagueFormat)).id;
    });

    it('stays open until the cancellation is recorded, then finishes and stays finished', async () => {
      await expect(
        recalculateLeagueRoundMatchups({ leagueId: LEAGUE, round: ROUND })
      ).resolves.toMatchObject({ status: 'SCHEDULED', recalculated: 0 });
      await expect(
        recalculateLeagueRoundMatchups({ leagueId: LEAGUE, round: ROUND, finalize: true })
      ).resolves.toMatchObject({ status: 'SCHEDULED', recalculated: 0 });

      await recordCancellation();

      await expect(
        recalculateLeagueRoundMatchups({ leagueId: LEAGUE, round: ROUND })
      ).resolves.toMatchObject({ status: 'FINAL', recalculated: 1 });

      // The Carlton starter did not play, so the Geelong interchange player came on for him.
      const slots = await prisma.leagueLineupPlayer.findMany({
        where: { lineup: { leagueId: LEAGUE, memberId: MEMBERS[0] } },
        select: { playerId: true, slot: true },
        orderBy: { playerId: 'asc' },
      });
      expect(slots).toEqual([
        { playerId: 'int-cx-car', slot: 'INTERCHANGE' },
        { playerId: 'int-cx-gee', slot: 'MID' },
        { playerId: 'int-cx-sub', slot: 'MID' },
      ]);
      const home = await prisma.leagueMatchupScore.findUniqueOrThrow({
        where: { matchupId_memberId: { matchupId, memberId: MEMBERS[0] } },
      });
      expect(home.status).toBe('FINAL');
      // In No Losers, Hawthorn lost, so the Hawthorn player counts nothing.
      const lost = leagueFormat === 'NO_LOSERS';
      expect(home.categoriesJson).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ category: 'goals', homeValue: 5, awayValue: lost ? 0 : 4 }),
          expect.objectContaining({ category: 'tackles', homeValue: 4, awayValue: lost ? 0 : 2 }),
        ])
      );

      // The fixture feed still has no match page for the game and calls it in progress.
      await pgFixtureStore(pool).write([
        {
          match_uid: CANCELLED,
          season: AFL_SEASON,
          round_number: AFL_ROUND,
          round: AFL_ROUND,
          home_team: 'Carlton',
          away_team: 'Collingwood',
          venue: 'M.C.G.',
          start_time_utc: cancelledFixture.startTimeUtc.toISOString(),
          status: 'in_progress',
          confirmed_bye_teams: [],
          data_source: 'footywire_fitzroy',
        },
      ]);
      await expect(
        prisma.aflMatch.findUniqueOrThrow({ where: { matchUid: CANCELLED } })
      ).resolves.toMatchObject({ status: 'in_progress' });

      await expect(
        recalculateLeagueRoundMatchups({ leagueId: LEAGUE, round: ROUND })
      ).resolves.toMatchObject({ status: 'FINAL' });
      await expect(
        recalculateLeagueRoundMatchups({ leagueId: LEAGUE, round: ROUND, finalize: true })
      ).resolves.toMatchObject({ status: 'FINAL' });
      await expect(
        prisma.leagueMatchup.findUniqueOrThrow({ where: { id: matchupId } })
      ).resolves.toMatchObject({ status: 'FINAL', winnerMemberId: MEMBERS[0] });
    });
  }
);
