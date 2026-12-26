/**
 * End-to-end PostgreSQL integration test for Milestone 2.3:
 * Verifies that `etlRoundData`, `readFixtureGamesStartedBetween`, `resolveCurrentStatsSeason`, and
 * `getCategoryRankings` read directly from PostgreSQL (`AflMatch` + `PlayerMatchStat` + `Player`)
 * with zero Firestore access.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/firebaseAdmin', () => {
  throw new Error('PostgreSQL app readers must never import or call Firebase Admin');
});

import { prisma } from '@/lib/prisma';
import {
  getLiveMatchDataResult,
  getRoundMatchesResult,
  getRoundPlayerStatsResult,
} from '@/server/etl/etlRoundData';
import { readFixtureGamesStartedBetween } from '@/server/etl/missingAflResults';
import { getCategoryRankings } from '@/server/rankings/getCategoryRankings';

const SEASON = 1903;
const PLAYER_ID = 'int-pg-reader-player-1';
const MATCH_FINAL = `${SEASON}-R1-CAR-COL`;
const MATCH_LIVE = `${SEASON}-R2-GEE-HAW`;

async function cleanup() {
  await prisma.playerMatchStat.deleteMany({ where: { season: SEASON } });
  await prisma.aflMatch.deleteMany({ where: { season: SEASON } });
  await prisma.player.deleteMany({ where: { id: PLAYER_ID } });
}

describe('PostgreSQL app readers (Milestone 2.3)', () => {
  beforeEach(async () => {
    await cleanup();
    await prisma.player.create({
      data: {
        id: PLAYER_ID,
        name: 'Pg Reader Mid',
        club: 'Carlton',
        position: 'MID/FWD',
        active: true,
      },
    });
    await prisma.aflMatch.createMany({
      data: [
        {
          matchUid: MATCH_FINAL,
          season: SEASON,
          roundNumber: 1,
          homeTeam: 'Carlton',
          awayTeam: 'Collingwood',
          venue: 'M.C.G.',
          startTimeUtc: new Date('1903-03-20T08:30:00.000Z'),
          status: 'final',
          confirmedByeTeamsJson: ['Adelaide'],
        },
        {
          matchUid: MATCH_LIVE,
          season: SEASON,
          roundNumber: 2,
          homeTeam: 'Geelong',
          awayTeam: 'Hawthorn',
          venue: 'M.C.G.',
          startTimeUtc: new Date('1903-03-27T08:30:00.000Z'),
          status: 'in_progress',
          confirmedByeTeamsJson: [],
        },
      ],
    });
    await prisma.playerMatchStat.createMany({
      data: [
        {
          matchUid: MATCH_FINAL,
          footywirePlayerUid: 'ply_pg_reader_mid',
          playerId: PLAYER_ID,
          season: SEASON,
          roundNumber: 1,
          team: 'Carlton',
          teamAbbr: 'CAR',
          opposition: 'Collingwood',
          oppositionAbbr: 'COL',
          playerName: 'Pg Reader Mid',
          statsJson: {
            goals: 2,
            tackles: 6,
            inside_50s: 5,
            intercepts: 2,
            contested_marks: 1,
            rebound_50s: 2,
            contested_possessions: 14,
            effective_disposals: 22,
            score_involvements: 7,
          },
          disposals: 28,
          togPct: 85,
          sourceChecksum: 'chk-r1',
        },
        {
          matchUid: MATCH_LIVE,
          footywirePlayerUid: 'ply_pg_reader_mid',
          playerId: PLAYER_ID,
          season: SEASON,
          roundNumber: 2,
          team: 'Carlton',
          teamAbbr: 'CAR',
          opposition: 'Hawthorn',
          oppositionAbbr: 'HAW',
          playerName: 'Pg Reader Mid',
          statsJson: {
            goals: 4,
            tackles: 8,
            inside_50s: 7,
            intercepts: 3,
            contested_marks: 2,
            rebound_50s: 1,
            contested_possessions: 18,
            effective_disposals: 26,
            score_involvements: 9,
          },
          disposals: 32,
          togPct: 90,
          sourceChecksum: 'chk-r2',
        },
      ],
    });
  });

  afterAll(cleanup);

  it('reads round fixtures, round stats, live matches, fixture windows, and rankings from PostgreSQL', async () => {
    const roundMatches = await getRoundMatchesResult(SEASON, 1);
    expect(roundMatches.ok).toBe(true);
    if (roundMatches.ok) {
      expect(roundMatches.matches).toHaveLength(1);
      expect(roundMatches.matches[0]).toMatchObject({
        match_uid: MATCH_FINAL,
        home_team: 'Carlton',
        confirmed_bye_teams: ['Adelaide'],
      });
    }

    const roundStats = await getRoundPlayerStatsResult(SEASON, 1);
    expect(roundStats.ok).toBe(true);
    if (roundStats.ok) {
      expect(roundStats.stats).toHaveLength(1);
      expect(roundStats.stats[0]).toMatchObject({
        match_uid: MATCH_FINAL,
        player_uid: 'ply_pg_reader_mid',
      });
    }

    const liveData = await getLiveMatchDataResult();
    expect(liveData.ok).toBe(true);
    if (liveData.ok) {
      expect(liveData.matches.some((match) => match.match_uid === MATCH_LIVE)).toBe(true);
      expect(liveData.stats.some((stat) => stat.match_uid === MATCH_LIVE)).toBe(true);
    }

    const windowGames = await readFixtureGamesStartedBetween(
      '1903-03-19T00:00:00.000Z',
      '1903-03-21T00:00:00.000Z'
    );
    expect(windowGames.map((game) => game.match_uid)).toEqual([MATCH_FINAL]);

    const rankings = await getCategoryRankings({ season: SEASON, period: 'last1' });
    expect(rankings.players).toHaveLength(1);
    expect(rankings.players[0]).toMatchObject({
      playerId: PLAYER_ID,
      playerName: 'Pg Reader Mid',
      position: 'MID/FWD',
      games: 1,
    });
    expect(rankings.players[0].categories.goals?.perGame).toBe(4);
  });
});
