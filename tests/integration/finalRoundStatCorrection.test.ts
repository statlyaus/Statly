/**
 * An AFL stat correction can reach `PlayerMatchStat` after a fantasy round is FINAL: the stats ETL
 * keeps re-reading the season's latest round and rewrites a row whose source checksum changed. The
 * hourly scoring job re-scores a FINAL regular-season round whose stat rows changed after it was
 * finalised, while the round started within `FINAL_ROUND_STAT_CORRECTION_WINDOW_DAYS`, and records
 * every changed result as a `FINAL_ROUND_RESCORED` audit entry. Finals rounds and older rounds keep
 * their stored results. Reads go through the real PostgreSQL readers and the real ETL stats writer.
 */
import { Pool } from 'pg';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { prisma } from '@/lib/prisma';
import { FINAL_ROUND_STAT_CORRECTION_WINDOW_DAYS } from '@/server/leagues/finalRoundStatCorrections';
import { scoreStartedLeagueRounds } from '@/server/leagues/roundScoringSchedule';

import { type PreparedPlayerStatRow, pgStatsStore } from '../../etl/statsStore';

import { deleteLeagueFixtures } from './helpers/deleteLeagueFixtures';

const AFL_SEASON = 2093;
const AFL_ROUND = 7;
const ROUND = 1;
const MATCH = `${AFL_SEASON}-R${AFL_ROUND}-GEE-HAW`;
const LEAGUE = 'int-statfix-league';
const SETTINGS = 'int-statfix-settings';
const SEASON = 'int-statfix-season';
const USERS = ['int-statfix-owner', 'int-statfix-rival'];
const MEMBERS = ['int-statfix-m1', 'int-statfix-m2'];
// Stat rows use the Statly player id as the Footywire id, so they reach the player unlinked. Both
// play for the winning club, so No Losers counts them too.
const PLAYERS = ['int-statfix-p1', 'int-statfix-p2'];

const DAY = 24 * 60 * 60 * 1000;
const ROUND_START = new Date('2093-05-01T09:30:00.000Z');
const SCORED_AT = new Date(ROUND_START.getTime() + 3 * DAY);

const pool = new Pool({ connectionString: process.env.DATABASE_URL_TEST, max: 2 });

async function removeFixture() {
  await deleteLeagueFixtures(prisma, {
    leagueIds: [LEAGUE],
    playerIds: PLAYERS,
    settingsIds: [SETTINGS],
    userIds: USERS,
  });
  await prisma.aflMatchResult.deleteMany({ where: { season: AFL_SEASON } });
  await prisma.playerMatchStat.deleteMany({ where: { season: AFL_SEASON } });
  await prisma.aflMatch.deleteMany({ where: { season: AFL_SEASON } });
}

/** The row the ETL writes for a player; a changed goal count changes its source checksum. */
function statRow(playerId: string, goals: number): PreparedPlayerStatRow {
  return {
    matchUid: MATCH,
    footywirePlayerUid: playerId,
    season: AFL_SEASON,
    roundNumber: AFL_ROUND,
    team: 'Geelong',
    teamAbbr: 'GEE',
    opposition: 'Hawthorn',
    oppositionAbbr: 'HAW',
    playerName: playerId,
    stats: { minutes: 90, goals } as unknown as PreparedPlayerStatRow['stats'],
    rawRow: {} as PreparedPlayerStatRow['rawRow'],
    disposals: null,
    togPct: null,
    sourceChecksum: `chk-${playerId}-${goals}`,
    dataSource: 'footywire_fitzroy',
  };
}

const writeStats = (goals: [number, number]) =>
  pgStatsStore(pool).upsertStats(PLAYERS.map((playerId, index) => statRow(playerId, goals[index])));

async function seed(leagueFormat: 'STANDARD' | 'BLOODSUCKER' | 'NO_LOSERS') {
  await removeFixture();
  await prisma.aflMatch.create({
    data: {
      matchUid: MATCH,
      season: AFL_SEASON,
      roundNumber: AFL_ROUND,
      homeTeam: 'Geelong',
      awayTeam: 'Hawthorn',
      venue: 'M.C.G.',
      startTimeUtc: ROUND_START,
      status: 'final',
      confirmedByeTeamsJson: [],
    },
  });
  if (leagueFormat === 'NO_LOSERS') {
    await prisma.aflMatchResult.create({
      data: {
        season: AFL_SEASON,
        round: AFL_ROUND,
        matchId: 'fw-statfix',
        matchUid: MATCH,
        homeClub: 'Geelong',
        awayClub: 'Hawthorn',
        homePoints: 100,
        awayPoints: 80,
        margin: 20,
        status: 'FINAL',
        fetchedAt: new Date(ROUND_START.getTime() + DAY),
        contentHash: 'hash-statfix',
      },
    });
  }
  await prisma.player.createMany({
    data: PLAYERS.map((id) => ({ id, name: id, club: 'Geelong', position: 'MID' })),
  });
  await writeStats([2, 1]);

  for (const id of USERS) {
    await prisma.user.create({
      data: { id, email: `${id}@statly.local`, passwordHash: 'x', displayName: id },
    });
  }
  await prisma.leagueSettings.create({
    data: {
      id: SETTINGS,
      rosterSize: 1,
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
      name: 'Stat correction',
      inviteCode: 'INTSTFX',
      ownerId: USERS[0]!,
      settingsId: SETTINGS,
      categoriesJson: ['goals'],
    },
  });
  await prisma.leagueSeason.create({
    data: { id: SEASON, leagueId: LEAGUE, label: `${AFL_SEASON} season`, year: AFL_SEASON },
  });
  await prisma.league.update({ where: { id: LEAGUE }, data: { activeSeasonId: SEASON } });
  for (const [index, id] of MEMBERS.entries()) {
    await prisma.leagueMember.create({
      data: {
        id,
        leagueId: LEAGUE,
        userId: USERS[index]!,
        role: index === 0 ? 'OWNER' : 'MANAGER',
        teamName: id,
      },
    });
    await prisma.leagueRosterPlayer.create({
      data: { leagueId: LEAGUE, memberId: id, playerId: PLAYERS[index]!, slot: 'MID' },
    });
    await prisma.leagueLineup.create({
      data: {
        leagueId: LEAGUE,
        seasonId: SEASON,
        memberId: id,
        round: ROUND,
        players: { create: { playerId: PLAYERS[index]!, slot: 'MID', slotIndex: 0 } },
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
      startsAt: ROUND_START,
      publishedAt: new Date('2093-02-01T00:00:00.000Z'),
    },
  });
  return prisma.leagueMatchup.create({
    data: {
      leagueId: LEAGUE,
      round: ROUND,
      fixtureVersion: 1,
      competitionRoundId: competitionRound.id,
      homeMemberId: MEMBERS[0]!,
      awayMemberId: MEMBERS[1]!,
      startsAt: ROUND_START,
    },
  });
}

const audits = () =>
  prisma.leagueCompetitionAudit.findMany({
    where: { leagueId: LEAGUE, eventType: 'FINAL_ROUND_RESCORED' },
  });

const matchupResult = (matchupId: string) =>
  prisma.leagueMatchup.findUniqueOrThrow({
    where: { id: matchupId },
    select: { status: true, winnerMemberId: true },
  });

const standings = () =>
  prisma.leagueStanding.findMany({
    where: { leagueId: LEAGUE, seasonId: SEASON },
    select: { memberId: true, wins: true, losses: true },
    orderBy: { memberId: 'asc' },
  });

afterAll(async () => {
  await removeFixture();
  await pool.end();
});

describe.each(['STANDARD', 'BLOODSUCKER', 'NO_LOSERS'] as const)(
  'a stat correction after a %s round is FINAL',
  (leagueFormat) => {
    let matchupId: string;

    beforeEach(async () => {
      matchupId = (await seed(leagueFormat)).id;
      const run = await scoreStartedLeagueRounds(SCORED_AT);
      expect(run.failedLeagueIds).not.toContain(LEAGUE);
      await expect(matchupResult(matchupId)).resolves.toEqual({
        status: 'FINAL',
        winnerMemberId: MEMBERS[0],
      });
    });

    it('re-scores the round, records the change and moves the ladder', async () => {
      // The AFL credits the away team's player with two more goals.
      await expect(writeStats([2, 3])).resolves.toMatchObject({ written: 1 });

      const run = await scoreStartedLeagueRounds(new Date(SCORED_AT.getTime() + DAY));

      expect(run.failedLeagueIds).not.toContain(LEAGUE);
      await expect(matchupResult(matchupId)).resolves.toEqual({
        status: 'FINAL',
        winnerMemberId: MEMBERS[1],
      });
      const rows = await audits();
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        actorMemberId: null,
        payloadJson: {
          seasonId: SEASON,
          round: ROUND,
          matchupId,
          trigger: 'cron',
          before: { status: 'FINAL', winnerMemberId: MEMBERS[0] },
          after: { status: 'FINAL', winnerMemberId: MEMBERS[1] },
        },
      });
      await expect(standings()).resolves.toEqual([
        { memberId: MEMBERS[0], wins: 0, losses: 1 },
        { memberId: MEMBERS[1], wins: 1, losses: 0 },
      ]);

      // A later run records nothing more: the correction is already applied, and a re-score inside
      // the write margin reproduces the stored result.
      await scoreStartedLeagueRounds(new Date(SCORED_AT.getTime() + 2 * DAY));
      await expect(audits()).resolves.toHaveLength(1);
    });

    it('leaves the stored result once the round is outside the correction window', async () => {
      await writeStats([2, 3]);

      await scoreStartedLeagueRounds(
        new Date(ROUND_START.getTime() + (FINAL_ROUND_STAT_CORRECTION_WINDOW_DAYS + 1) * DAY)
      );

      await expect(matchupResult(matchupId)).resolves.toEqual({
        status: 'FINAL',
        winnerMemberId: MEMBERS[0],
      });
      await expect(audits()).resolves.toEqual([]);
    });

    it('never re-scores a finals round', async () => {
      await prisma.leagueCompetitionRound.updateMany({
        where: { leagueId: LEAGUE, round: ROUND },
        data: { phase: 'FINALS' },
      });
      await writeStats([2, 3]);

      await scoreStartedLeagueRounds(new Date(SCORED_AT.getTime() + DAY));

      await expect(matchupResult(matchupId)).resolves.toEqual({
        status: 'FINAL',
        winnerMemberId: MEMBERS[0],
      });
      await expect(audits()).resolves.toEqual([]);
    });
  }
);
