import type { PrismaClient } from '@prisma/client';

import {
  matchScore,
  RECENT_SCORES_MS,
  roundByes,
  roundInFocus,
  roundTimesSet,
  type FixtureRoundView,
  type MatchScore,
  type StoredLiveScore,
  type StoredResult,
} from '@/lib/aflFixtureView';
import { logger } from '@/lib/logger';
import { prisma } from '@/lib/prisma';
import { aflMatchJoinKey } from '@/server/etl/aflMatchJoinKey';
import {
  currentTippingSeason,
  loadSeasonFixture,
  loadSeasonResults,
  type TippingFixtureRow,
} from '@/server/tipping/fixture';
import { finalsWeekOf } from '@/server/tipping/gauntletRules';

export type FixtureClient = Pick<PrismaClient, 'aflMatch' | 'aflMatchResult' | 'aflLiveScore'>;

const DAY_MS = 24 * 3_600_000;

/** Live scores are extra: if they cannot be read, the fixture and official results still show. */
async function loadLiveScores(
  matchUids: readonly string[],
  client: FixtureClient
): Promise<Map<string, StoredLiveScore>> {
  if (matchUids.length === 0) return new Map();
  try {
    const rows = await client.aflLiveScore.findMany({
      where: { matchUid: { in: [...matchUids] } },
    });
    return new Map(rows.map((row) => [row.matchUid, row]));
  } catch (error) {
    logger.error('AFL live scores could not be read', error as Error);
    return new Map();
  }
}

export async function scoresFor(
  matches: readonly TippingFixtureRow[],
  season: number,
  now: Date,
  client: FixtureClient
): Promise<Map<string, MatchScore>> {
  const started = matches.filter((match) => match.startTimeUtc <= now);
  if (started.length === 0) return new Map();
  const [results, live] = await Promise.all([
    loadSeasonResults(season, client),
    loadLiveScores(
      started.map((match) => match.matchUid),
      client
    ),
  ]);
  const byKey = new Map(
    results.map((result) => [aflMatchJoinKey(result.matchUid) ?? result.matchUid, result])
  );
  const scores = new Map<string, MatchScore>();
  for (const match of started) {
    const found = byKey.get(aflMatchJoinKey(match.matchUid) ?? match.matchUid);
    // The key ignores which club is home, so a result stored the other way round is turned over.
    const result: StoredResult | null =
      found && found.homeClub !== match.homeTeam
        ? { status: found.status, homePoints: found.awayPoints, awayPoints: found.homePoints }
        : (found ?? null);
    const score = matchScore(match.startTimeUtc, result, live.get(match.matchUid) ?? null, now);
    if (score) scores.set(match.matchUid, score);
  }
  return scores;
}

function toRound(
  season: number,
  round: number,
  matches: readonly TippingFixtureRow[],
  scores: ReadonlyMap<string, MatchScore>,
  finalsWeek: number | null
): FixtureRoundView {
  return {
    season,
    round,
    finalsWeek,
    timesSet: roundTimesSet(matches.map((match) => match.startTimeUtc)),
    matches: matches.map((match) => ({
      matchUid: match.matchUid,
      homeTeam: match.homeTeam,
      awayTeam: match.awayTeam,
      venue: match.venue,
      startTimeUtc: match.startTimeUtc.toISOString(),
      score: scores.get(match.matchUid) ?? null,
    })),
  };
}

export interface FixturePageView {
  readonly season: number;
  /** Every round in the season, in order. Empty until the season's fixture is loaded. */
  readonly rounds: readonly { readonly round: number; readonly finalsWeek: number | null }[];
  /** The season's clubs by name. */
  readonly clubs: readonly string[];
  readonly selected: (FixtureRoundView & { readonly byes: readonly string[] }) | null;
}

/** One round of the current season, or the next one in the off-season, with the list of rounds. */
export async function loadFixturePage(
  requestedRound: number | null,
  now: Date = new Date(),
  client: FixtureClient = prisma
): Promise<FixturePageView> {
  const season = await currentTippingSeason(now, client);
  const fixture = await loadSeasonFixture(season, client);
  const rounds = [...new Set(fixture.map((match) => match.round))]
    .sort((a, b) => a - b)
    .map((number) => ({ round: number, finalsWeek: finalsWeekOf(fixture, number) }));
  const clubs = [...new Set(fixture.flatMap((match) => [match.homeTeam, match.awayTeam]))].sort(
    (a, b) => a.localeCompare(b, 'en-AU')
  );
  const round =
    requestedRound !== null && rounds.some((listed) => listed.round === requestedRound)
      ? requestedRound
      : roundInFocus(fixture, now);
  if (round === null) return { season, rounds, clubs, selected: null };
  const matches = fixture.filter((match) => match.round === round);
  const scores = await scoresFor(matches, season, now, client);
  const finalsWeek = finalsWeekOf(fixture, round);
  return {
    season,
    rounds,
    clubs,
    selected: {
      ...toRound(season, round, matches, scores, finalsWeek),
      byes: finalsWeek === null ? roundByes(fixture, round) : [],
    },
  };
}

export interface UpcomingFixture {
  readonly season: number;
  /** The round in focus and the one after it: the page may be read long after it was built. */
  readonly rounds: readonly FixtureRoundView[];
  /** True until the season's first match starts. */
  readonly preseason: boolean;
}

/**
 * The home page's fixture. Null when there is nothing left to play. The page is cached for up to a day,
 * so it carries results only: the visitor's browser asks for any score that can still change.
 */
export async function loadUpcomingFixture(
  now: Date = new Date(),
  client: FixtureClient = prisma
): Promise<UpcomingFixture | null> {
  const season = await currentTippingSeason(now, client);
  const fixture = await loadSeasonFixture(season, client);
  const last = fixture.at(-1);
  const focus = roundInFocus(fixture, now);
  if (!last || focus === null || last.startTimeUtc.getTime() + DAY_MS < now.getTime()) return null;
  const next = fixture.find((match) => match.round > focus)?.round;
  const shown = fixture.filter((match) => match.round === focus || match.round === next);
  const scores = new Map(
    [...(await scoresFor(shown, season, now, client))].filter(
      ([, { state }]) => state === 'final' || state === 'abandoned'
    )
  );
  return {
    season,
    preseason: fixture[0].startTimeUtc > now,
    rounds: [focus, ...(next === undefined ? [] : [next])].map((round) =>
      toRound(
        season,
        round,
        shown.filter((match) => match.round === round),
        scores,
        finalsWeekOf(fixture, round)
      )
    ),
  };
}

/** The scores of matches that started in the last two days, by match, for pages already open. */
export async function loadRecentScores(
  now: Date = new Date(),
  client: FixtureClient = prisma
): Promise<Record<string, MatchScore>> {
  const season = await currentTippingSeason(now, client);
  const recent = (await loadSeasonFixture(season, client)).filter(
    ({ startTimeUtc }) =>
      startTimeUtc <= now && startTimeUtc.getTime() > now.getTime() - RECENT_SCORES_MS
  );
  return Object.fromEntries(await scoresFor(recent, season, now, client));
}
