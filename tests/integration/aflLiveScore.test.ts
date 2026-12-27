/** `etl/liveScoreStore.ts` against the migrated schema, read back the way the fixture page reads it. */
import { Pool } from 'pg';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { prisma } from '@/lib/prisma';
import {
  loadFixturePage,
  loadRecentScores,
  loadUpcomingFixture,
} from '@/server/aflFixture/loadFixture';
import { loadClubSeason, loadLadder, loadMatchPage } from '@/server/aflFixture/loadMatch';

import { pgLiveScoreStore } from '../../etl/liveScoreStore';

const SEASON = 2091;
const START = new Date('2091-03-17T08:30:00Z');
const HOUR = 3_600_000;
const uid = `${SEASON}-R1-SYD-GEE`;
const pool = new Pool({ connectionString: process.env.DATABASE_URL_TEST, max: 1 });
const store = pgLiveScoreStore(pool);
const during = new Date(START.getTime() + HOUR);

async function clear() {
  await prisma.$executeRaw`DELETE FROM "AflMatchResult" WHERE "season" = ${SEASON}`;
  await prisma.aflMatch.deleteMany({ where: { season: SEASON } });
}

beforeEach(async () => {
  await clear();
  await prisma.aflMatch.createMany({
    data: [
      {
        matchUid: uid,
        homeTeam: 'Sydney',
        awayTeam: 'Geelong',
        roundNumber: 1,
        startTimeUtc: START,
      },
      {
        matchUid: `${SEASON}-R2-GEE-HAW`,
        homeTeam: 'Geelong',
        awayTeam: 'Hawthorn',
        roundNumber: 2,
        startTimeUtc: new Date(START.getTime() + 168 * HOUR),
      },
    ].map((match) => ({
      ...match,
      season: SEASON,
      venue: 'S.C.G.',
      status: 'scheduled' as const,
      confirmedByeTeamsJson: [],
      lastUpdatedAt: new Date(START.getTime() - HOUR),
    })),
  });
});

afterAll(async () => {
  await clear();
  await pool.end();
  await prisma.$disconnect();
});

describe('AFL live scores', () => {
  it('finds the match being played and stores its latest score', async () => {
    const matches = await store.readMatches(START.getTime() - HOUR, during.getTime());
    expect(matches).toEqual([
      { matchUid: uid, homeTeam: 'Sydney', awayTeam: 'Geelong', startMs: START.getTime() },
    ]);
    const score = {
      matchUid: uid,
      homePoints: 20,
      awayPoints: 14,
      homeGoals: 3,
      awayGoals: 2,
      clock: 'Q2 1:02',
      percentComplete: 27,
      checkedAt: during,
    };
    await store.write([score]);
    await store.write([{ ...score, checkedAt: new Date(during.getTime() + 1_000) }]);
    const goal = { ...score, homePoints: 26, homeGoals: 4, clock: null };
    await store.write([{ ...goal, checkedAt: new Date(during.getTime() + 5_000) }]);
    const halfTime = { ...goal, clock: 'Half Time', percentComplete: 50 };
    await store.write([{ ...halfTime, checkedAt: new Date(during.getTime() + 6_000) }]);
    await store.write([{ ...halfTime, checkedAt: new Date(during.getTime() + 9_000) }]);
    // A slower run of the job saves an older score last.
    await store.write([{ ...score, checkedAt: new Date(during.getTime() - 60_000) }]);

    // One change for each score and break, when it was first seen, and none for the late save.
    const { timeline } = (await loadMatchPage(uid, during))!;
    expect(timeline.percentComplete).toBe(50);
    expect(timeline.changes).toMatchObject([
      { homePoints: 20, awayPoints: 14, homeGoals: 3, clock: 'Q2 1:02' },
      { homePoints: 26, awayPoints: 14, homeGoals: 4, clock: null },
      { homePoints: 26, awayPoints: 14, homeGoals: 4, clock: 'Half Time' },
    ]);

    expect(await loadRecentScores(during)).toEqual({
      [uid]: {
        state: 'live',
        homePoints: 26,
        awayPoints: 14,
        clock: 'Half Time',
        goals: { home: 4, away: 2 },
      },
    });
    const later = new Date(during.getTime() + 10 * 60_000);
    expect((await loadRecentScores(later))[uid].state).toBe('delayed');
    // The home page is cached, so it never carries a score that can still change.
    expect((await loadUpcomingFixture(during))?.rounds[0].matches[0].score).toBeNull();
  });

  it('gives way to the official result', async () => {
    await store.write([
      {
        matchUid: uid,
        homePoints: 26,
        awayPoints: 14,
        homeGoals: null,
        awayGoals: null,
        clock: null,
        percentComplete: 100,
        checkedAt: during,
      },
    ]);
    await prisma.aflMatchResult.create({
      data: {
        season: SEASON,
        round: 1,
        matchId: '20910001',
        matchUid: uid,
        homeClub: 'Sydney',
        awayClub: 'Geelong',
        homePoints: 90,
        awayPoints: 91,
        margin: -1,
        status: 'FINAL',
        fetchedAt: during,
        contentHash: 'live-score-test',
      },
    });
    const page = await loadFixturePage(1, new Date(START.getTime() + 5 * HOUR));
    expect(page.rounds.map(({ round }) => round)).toEqual([1, 2]);
    expect(page.selected?.matches[0].score).toMatchObject({ state: 'final', awayPoints: 91 });
  });

  it('opens on the coming round before the season', async () => {
    const before = new Date(START.getTime() - 24 * HOUR);
    expect((await loadFixturePage(null, before)).selected?.round).toBe(1);
    const upcoming = await loadUpcomingFixture(before);
    expect(upcoming).toMatchObject({ season: SEASON, preseason: true });
    expect(upcoming?.rounds.map((round) => round.round)).toEqual([1, 2]);
  });

  it('shows a match, a club season and a ladder without the result in the form before it', async () => {
    await prisma.aflMatchResult.create({
      data: {
        season: SEASON,
        round: 1,
        matchId: '20910001',
        // Stored the other way round from the fixture.
        matchUid: `${SEASON}-R1-GEE-SYD`,
        homeClub: 'Geelong',
        awayClub: 'Sydney',
        homePoints: 91,
        awayPoints: 90,
        margin: 1,
        status: 'FINAL',
        fetchedAt: during,
        contentHash: 'match-page-test',
      },
    });
    const after = new Date(START.getTime() + 24 * HOUR);

    const opener = await loadMatchPage(uid, after);
    expect(opener?.match.score).toMatchObject({ state: 'final', homePoints: 90 });
    expect(opener?.away.recent).toEqual([]);
    expect(opener?.home.standing).toBeNull();

    const next = await loadMatchPage(`${SEASON}-R2-GEE-HAW`, after);
    expect(next?.home.recent).toMatchObject([{ matchUid: uid, homePoints: 91, awayPoints: 90 }]);
    expect(next?.home.standing).toMatchObject({ rank: 1, wins: 1, ladderSeason: SEASON });
    expect(await loadMatchPage(`${SEASON}-R3-GEE-HAW`, after)).toBeNull();

    const season = await loadClubSeason('geelong', after);
    expect(season?.matches.map((match) => match.round)).toEqual([1, 2]);
    expect(await loadClubSeason('nobody', after)).toBeNull();

    const ladder = await loadLadder(after);
    expect(ladder?.rows.map(({ club, played, form }) => [club, played, form])).toEqual([
      ['Geelong', 1, ['W']],
      ['Sydney', 1, ['L']],
      ['Hawthorn', 0, []],
    ]);
  });
});
