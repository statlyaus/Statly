/**
 * Tips survive fixture changes made after they were saved: a home and away swap in the same round
 * writes a new fixture row, and a time change can make another match start first. Either way the
 * tipster's pick and stored margin still show, still save and still score. A match that has locked
 * stays locked when a later fixture refresh pushes its start back.
 */
import { Pool } from 'pg';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { prisma } from '@/lib/prisma';
import { loadTippingRound } from '@/server/tipping/readModels';
import { saveTips } from '@/server/tipping/tipCommands';

import { ingestFixtureRows } from '../../etl/fixtureIngest';
import { pgFixtureStore } from '../../etl/fixtureStore';

const SEASON = 1904;
const USER = 'tipping-int-fixture-user';
const OTHER = 'tipping-int-fixture-other';

const hoursFromNow = (hours: number) => new Date(Date.now() + hours * 3_600_000);
const AFTER_ROUND = hoursFromNow(200);

const pool = new Pool({ connectionString: process.env.DATABASE_URL_TEST, max: 2 });
const fixtureStore = pgFixtureStore(pool);

/** Footywire's start time: the venue's wall clock, here Melbourne's for the M.C.G. */
const melbourneWallClock = (at: Date) =>
  new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Australia/Melbourne',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).format(at);

async function cleanup() {
  await prisma.tip.deleteMany({ where: { season: SEASON } });
  await prisma.$executeRaw`DELETE FROM "AflMatchResult" WHERE "season" = ${SEASON}`;
  await prisma.aflMatch.deleteMany({ where: { season: SEASON } });
  await prisma.user.deleteMany({ where: { id: { in: [USER, OTHER] } } });
}

function fixtureRow(
  home: [string, string],
  away: [string, string],
  start: Date
): Parameters<typeof prisma.aflMatch.create>[0]['data'] {
  return {
    matchUid: `${SEASON}-R1-${home[1]}-${away[1]}`,
    season: SEASON,
    roundNumber: 1,
    homeTeam: home[0],
    awayTeam: away[0],
    venue: 'M.C.G.',
    startTimeUtc: start,
    status: 'scheduled',
    confirmedByeTeamsJson: [],
  };
}

async function finalResult(
  matchUid: string,
  home: [string, number],
  away: [string, number],
  matchId: string
) {
  await prisma.aflMatchResult.create({
    data: {
      season: SEASON,
      round: 1,
      matchId,
      matchUid,
      homeClub: home[0],
      awayClub: away[0],
      homePoints: home[1],
      awayPoints: away[1],
      margin: home[1] - away[1],
      status: 'FINAL',
      fetchedAt: new Date(),
      contentHash: `hash-${matchId}`,
    },
  });
}

describe('tips through fixture changes', () => {
  beforeEach(cleanup);
  afterAll(async () => {
    await cleanup();
    await pool.end();
    await prisma.$disconnect();
  });

  it('keeps a tip and its margin when home and away swap in the same round', async () => {
    const before = `${SEASON}-R1-GEE-HAW`;
    const after = `${SEASON}-R1-HAW-GEE`;
    await prisma.aflMatch.create({
      data: fixtureRow(['Geelong', 'GEE'], ['Hawthorn', 'HAW'], hoursFromNow(24)),
    });
    const saved = await saveTips({
      userId: USER,
      season: SEASON,
      round: 1,
      tips: [{ matchUid: before, pickedClub: 'Geelong', margin: 12 }],
    });
    expect(saved.ok && saved.saved.length).toBe(1);

    // The next fixture refresh lists the game as Hawthorn v Geelong: a new row, written later.
    await new Promise((resolve) => setTimeout(resolve, 20));
    await prisma.aflMatch.create({
      data: fixtureRow(['Hawthorn', 'HAW'], ['Geelong', 'GEE'], hoursFromNow(24)),
    });

    const open = await loadTippingRound({ userId: USER, season: SEASON, round: 1 });
    expect(open?.matches.map((m) => m.matchUid)).toEqual([after]);
    expect(open?.matches[0]).toMatchObject({
      myTip: { pickedClub: 'Geelong', margin: 12 },
      isMarginMatch: true,
    });
    expect(open?.tipped).toBe(1);

    // Geelong win by 20 away from home: the tip counts and the margin is 8 out.
    await finalResult(after, ['Hawthorn', 60], ['Geelong', 80], '1904001');
    const played = await loadTippingRound({
      userId: USER,
      season: SEASON,
      round: 1,
      now: AFTER_ROUND,
    });
    expect(played?.matches[0]).toMatchObject({
      outcome: 'correct',
      split: { home: 0, away: 1, total: 1 },
    });
    expect(played).toMatchObject({ correct: 1, marginError: 8 });
  });

  it('scores a stored margin after its match stops being the first of the round', async () => {
    const first = `${SEASON}-R1-GEE-HAW`;
    const second = `${SEASON}-R1-CAR-RIC`;
    await prisma.aflMatch.createMany({
      data: [
        fixtureRow(['Geelong', 'GEE'], ['Hawthorn', 'HAW'], hoursFromNow(24)),
        fixtureRow(['Carlton', 'CAR'], ['Richmond', 'RIC'], hoursFromNow(48)),
      ],
    });
    const saved = await saveTips({
      userId: USER,
      season: SEASON,
      round: 1,
      tips: [
        { matchUid: first, pickedClub: 'Geelong', margin: 10 },
        { matchUid: second, pickedClub: 'Carlton', margin: null },
      ],
    });
    expect(saved.ok && saved.saved.length).toBe(2);

    // Geelong v Hawthorn moves to after Carlton v Richmond.
    await prisma.aflMatch.update({
      where: { matchUid: first },
      data: { startTimeUtc: hoursFromNow(72) },
    });

    const open = await loadTippingRound({ userId: USER, season: SEASON, round: 1 });
    expect(open?.matches.find((m) => m.matchUid === first)).toMatchObject({
      isMarginMatch: true,
      myTip: { pickedClub: 'Geelong', margin: 10 },
    });

    // Changing the margin on the match that carries it still saves.
    const changed = await saveTips({
      userId: USER,
      season: SEASON,
      round: 1,
      tips: [{ matchUid: first, pickedClub: 'Geelong', margin: 15 }],
    });
    expect(changed).toMatchObject({ ok: true, refused: [] });

    // A tipster with no margin yet puts it on the match that now starts first.
    const other = await saveTips({
      userId: OTHER,
      season: SEASON,
      round: 1,
      tips: [{ matchUid: second, pickedClub: 'Richmond', margin: 30 }],
    });
    expect(other).toMatchObject({ ok: true, refused: [] });

    // Once the match that now starts first has begun, the margin cannot be cleared to fall back on
    // a result already known.
    await prisma.aflMatch.update({
      where: { matchUid: second },
      data: { startTimeUtc: hoursFromNow(-1), status: 'in_progress' },
    });
    const cleared = await saveTips({
      userId: USER,
      season: SEASON,
      round: 1,
      tips: [{ matchUid: first, pickedClub: 'Geelong', margin: null }],
    });
    expect(cleared).toMatchObject({ ok: false, code: 'margin-not-allowed' });

    // Geelong win by 20; Carlton win by 40.
    await finalResult(first, ['Geelong', 90], ['Hawthorn', 70], '1904002');
    await finalResult(second, ['Carlton', 100], ['Richmond', 60], '1904003');
    const mine = await loadTippingRound({
      userId: USER,
      season: SEASON,
      round: 1,
      now: AFTER_ROUND,
    });
    expect(mine).toMatchObject({ correct: 2, marginError: 5 });
    const theirs = await loadTippingRound({
      userId: OTHER,
      season: SEASON,
      round: 1,
      now: AFTER_ROUND,
    });
    expect(theirs).toMatchObject({ correct: 0, marginError: 70 });
  });

  it('keeps a started match locked when the next fixture refresh pushes its start back', async () => {
    const matchUid = `${SEASON}-R1-SYD-COL`;
    await prisma.aflMatch.create({
      data: fixtureRow(['Sydney', 'SYD'], ['Collingwood', 'COL'], hoursFromNow(1)),
    });
    const early = await saveTips({
      userId: OTHER,
      season: SEASON,
      round: 1,
      tips: [{ matchUid, pickedClub: 'Collingwood', margin: null }],
    });
    expect(early).toMatchObject({ ok: true, refused: [] });

    // The bounce was six minutes ago: the match is locked and the tip split is on show.
    const bounce = hoursFromNow(-0.1);
    await prisma.aflMatch.update({
      where: { matchUid },
      data: { startTimeUtc: bounce, status: 'in_progress' },
    });
    const shown = await loadTippingRound({ userId: USER, season: SEASON, round: 1 });
    expect(shown?.matches[0]).toMatchObject({
      locked: true,
      split: { home: 0, away: 1, total: 1 },
    });

    // The next fixture refresh lists the start 30 minutes later, which the clock reads as not yet
    // started.
    await ingestFixtureRows(
      [
        {
          season: SEASON,
          season_game: 1,
          round_label: 'Round 1',
          home_team: 'Sydney',
          away_team: 'Collingwood',
          venue: 'M.C.G.',
          local_start: melbourneWallClock(hoursFromNow(0.4)),
          completed_match_count: 0,
        },
      ],
      {
        now: new Date(),
        readStored: (season) => fixtureStore.readStored(season),
        write: (matches) => fixtureStore.write(matches),
      }
    );

    const late = await saveTips({
      userId: USER,
      season: SEASON,
      round: 1,
      tips: [{ matchUid, pickedClub: 'Collingwood', margin: null }],
    });
    expect(late).toEqual({ ok: true, saved: [], refused: [{ matchUid, reason: 'locked' }] });

    const after = await loadTippingRound({ userId: USER, season: SEASON, round: 1 });
    expect(after?.matches[0]).toMatchObject({
      locked: true,
      split: { home: 0, away: 1, total: 1 },
      myTip: null,
    });
    expect(
      await prisma.aflMatch.findUniqueOrThrow({
        where: { matchUid },
        select: { startTimeUtc: true, status: true },
      })
    ).toEqual({ startTimeUtc: bounce, status: 'in_progress' });
  });
});
