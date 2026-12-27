import type { PrismaClient } from '@prisma/client';
import { cache } from 'react';

import { prisma } from '@/lib/prisma';
import { LISTED_AFL_MATCHES } from '@/server/etl/listedAflMatches';

import { countedRounds } from './gauntletRules';
import {
  liveFixture,
  resultFor,
  resultIndex,
  type StoredFixtureMatch,
  type TippingResult,
} from './scoring';

export interface TippingFixtureRow extends StoredFixtureMatch {
  readonly venue: string;
}

export type TippingClient = Pick<PrismaClient, 'aflMatch' | 'aflMatchResult'>;

/**
 * A season's fixture as tipping sees it: rows the AFL still lists, earliest first. One page render
 * reads it once per client and shares the array, so callers must not change it.
 */
export const loadSeasonFixture = cache(async function loadSeasonFixture(
  season: number,
  client: Pick<PrismaClient, 'aflMatch'> = prisma
): Promise<TippingFixtureRow[]> {
  const rows = await client.aflMatch.findMany({
    where: { season, ...LISTED_AFL_MATCHES },
    orderBy: [{ startTimeUtc: 'asc' }, { matchUid: 'asc' }],
    select: {
      matchUid: true,
      season: true,
      roundNumber: true,
      homeTeam: true,
      awayTeam: true,
      startTimeUtc: true,
      status: true,
      lastUpdatedAt: true,
      venue: true,
    },
  });
  return liveFixture(
    rows.map((row) => ({
      matchUid: row.matchUid,
      season: row.season,
      round: row.roundNumber,
      homeTeam: row.homeTeam,
      awayTeam: row.awayTeam,
      startTimeUtc: row.startTimeUtc,
      status: row.status,
      lastUpdatedAt: row.lastUpdatedAt,
      venue: row.venue,
    }))
  );
});

/** The season's current official results (`supersededById IS NULL`), shared like the fixture. */
export const loadSeasonResults = cache(async function loadSeasonResults(
  season: number,
  client: Pick<PrismaClient, 'aflMatchResult'> = prisma
): Promise<TippingResult[]> {
  return client.aflMatchResult.findMany({
    where: { season, supersededById: null },
    select: {
      matchUid: true,
      homeClub: true,
      awayClub: true,
      homePoints: true,
      awayPoints: true,
      status: true,
    },
  });
});

const IN_PROGRESS_WINDOW_MS = 6 * 3_600_000;

/**
 * The season tipping is on: the season of the next match to start (or a recently started match
 * currently in progress), or failing that the latest season with a fixture (the one after it with
 * `offSeason: 'next'`, for the tip sheet), or failing that the calendar year in
 * Melbourne.
 */
export async function currentTippingSeason(
  now: Date = new Date(),
  client: Pick<PrismaClient, 'aflMatch'> = prisma,
  offSeason: 'latest' | 'next' = 'latest'
): Promise<number> {
  const recentCutoff = new Date(now.getTime() - IN_PROGRESS_WINDOW_MS);
  const next = await client.aflMatch.findFirst({
    where: {
      OR: [
        { startTimeUtc: { gt: now } },
        { status: 'in_progress', startTimeUtc: { gt: recentCutoff } },
      ],
    },
    orderBy: { startTimeUtc: 'asc' },
    select: { season: true },
  });
  if (next) return next.season;
  const latest = await client.aflMatch.findFirst({
    orderBy: { season: 'desc' },
    select: { season: true },
  });
  if (latest) return offSeason === 'next' ? latest.season + 1 : latest.season;
  return Number(
    new Intl.DateTimeFormat('en-AU', { year: 'numeric', timeZone: 'Australia/Melbourne' }).format(
      now
    )
  );
}

/** Longer than any gap between finals weeks, and long enough to look back at the Grand Final. */
const SEASON_HOLD_MS = 10 * 24 * 3_600_000;

/**
 * The season the tip sheet and the Gauntlet open on. It is `currentTippingSeason` with
 * `offSeason: 'next'`, except that a season stays open for ten days after its last bounce. Without
 * that, the sheet left for next season's empty fixture as soon as the Grand Final started, or
 * between two finals weeks before the next one was listed.
 */
export async function tipSheetSeason(
  now: Date = new Date(),
  client: Pick<PrismaClient, 'aflMatch'> = prisma
): Promise<number> {
  const season = await currentTippingSeason(now, client, 'next');
  const held = await client.aflMatch.findFirst({
    where: {
      season: { lt: season },
      startTimeUtc: { gt: new Date(now.getTime() - SEASON_HOLD_MS), lte: now },
    },
    orderBy: { startTimeUtc: 'desc' },
    select: { season: true },
  });
  return held?.season ?? season;
}

/** The fixture ETL numbers the Grand Final this many rounds after the last home and away round. */
const GRAND_FINAL_WEEK = 4;

/**
 * The season new comps and renewals go on: `tipSheetSeason`, or the one after it once its Grand Final
 * has a result. A fixture with no match left to play is no sign that the season is over, because each
 * week of finals is listed only when the week before is done.
 */
export async function compSeason(
  now: Date = new Date(),
  client: TippingClient = prisma
): Promise<number> {
  const season = await tipSheetSeason(now, client);
  const [fixture, results] = await Promise.all([
    loadSeasonFixture(season, client),
    loadSeasonResults(season, client),
  ]);
  const lastRound = countedRounds(fixture).at(-1);
  const grandFinal =
    lastRound !== undefined &&
    fixture.find((match) => match.round === lastRound + GRAND_FINAL_WEEK);
  return grandFinal && resultFor(resultIndex(results), grandFinal.matchUid) ? season + 1 : season;
}

/** Whether a comp of this season is over, so its ladder is final and nobody else can join it. */
export async function isCompSeasonOver(
  season: number,
  now: Date = new Date(),
  client: TippingClient = prisma
): Promise<boolean> {
  return (await compSeason(now, client)) > season;
}
