import type { Prisma } from '@prisma/client';

import { defaultLeagueSeasonYear, leagueSeasonData } from '@/server/leagues/seasonYear';

/**
 * The season a league's fantasy state belongs to. Every league has an active season: league creation
 * sets one, and the 2026-11-08 season-scope migration gave one to every league that lacked it.
 * A league without one is a broken invariant, so season-scoped reads and writes fail closed rather
 * than fall back to league-wide rows.
 */
export class ActiveSeasonMissingError extends Error {
  constructor(readonly leagueId: string) {
    super(`League ${leagueId} has no active season`);
    this.name = 'ActiveSeasonMissingError';
  }
}

/** The active season id of an already-loaded league row. */
export function activeSeasonIdOf(league: { id: string; activeSeasonId: string | null }): string {
  if (!league.activeSeasonId) throw new ActiveSeasonMissingError(league.id);
  return league.activeSeasonId;
}

type LeagueSeasonReader = {
  league: {
    findUnique(args: {
      where: { id: string };
      select: { activeSeasonId: true };
    }): PromiseLike<{ activeSeasonId: string | null } | null>;
  };
};

/** Loads the league's active season id; throws when the league or its active season is missing. */
export async function requireActiveSeasonId(
  client: LeagueSeasonReader,
  leagueId: string
): Promise<string> {
  const league = await client.league.findUnique({
    where: { id: leagueId },
    select: { activeSeasonId: true },
  });
  return activeSeasonIdOf({ id: leagueId, activeSeasonId: league?.activeSeasonId ?? null });
}

/**
 * Creates a new league's season and makes it the active one; call it in the transaction that creates
 * the league. A league drafting (or created) after the Grand Final plays next season.
 */
export async function startLeagueSeason(
  tx: Prisma.TransactionClient,
  leagueId: string,
  draftOrCreatedAt: Date
): Promise<string> {
  const season = await tx.leagueSeason.create({
    data: { leagueId, ...leagueSeasonData(defaultLeagueSeasonYear(draftOrCreatedAt)) },
  });
  await tx.league.update({ where: { id: leagueId }, data: { activeSeasonId: season.id } });
  return season.id;
}

/**
 * Where-filter for season-scoped rows read or written by league (waiver claims and priority): the
 * row's season is the league's active season. A relation filter, so a write needs no extra read.
 */
export function inActiveSeason(leagueId: string) {
  return { season: { activeForLeague: { is: { id: leagueId } } } };
}

/** The same filter for rows of several leagues: each row is in its own league's active season. */
export const IN_ACTIVE_SEASON = { season: { activeForLeague: { isNot: null } } };

/**
 * Every competition round of the league's active season, for a read that runs beside the league's own
 * and so does not know its season or rules version yet. The caller keeps the current version's.
 */
export function activeSeasonRoundWhere(leagueId: string) {
  return {
    leagueId,
    ...inActiveSeason(leagueId),
  } satisfies Prisma.LeagueCompetitionRoundWhereInput;
}

/**
 * The league's current fixture: competition rounds of its active season at the league's current
 * rules version. Rounds of an older season are that season's history, never current, so a league
 * that has moved to a new season and not yet published its fixture has no current round, even though
 * its rules version still names last season's fixture. Every read of "the league's rounds" goes
 * through this rule (tests/unit/activeSeasonFixtureReaders.test.ts enforces it).
 */
export function currentFixtureRoundWhere(input: {
  leagueId: string;
  seasonId: string;
  fixtureVersion: number;
}) {
  return {
    leagueId: input.leagueId,
    seasonId: input.seasonId,
    fixtureVersion: input.fixtureVersion,
  } satisfies Prisma.LeagueCompetitionRoundWhereInput;
}

/**
 * Matchups in no competition round, from before a league's first published fixture. They name no
 * season, so they count only for a league that has never had another one; after a rollover they are
 * history.
 */
export function roundlessMatchupWhere(input: { leagueId: string; seasonId: string }) {
  return {
    leagueId: input.leagueId,
    competitionRoundId: null,
    league: { seasons: { every: { id: input.seasonId } } },
  } satisfies Prisma.LeagueMatchupWhereInput;
}

/** Matchups of the current fixture: those in a current round, or in no round at all (legacy). */
export function currentFixtureMatchupWhere(input: {
  leagueId: string;
  seasonId: string;
  fixtureVersion: number;
}) {
  return {
    leagueId: input.leagueId,
    fixtureVersion: input.fixtureVersion,
    OR: [roundlessMatchupWhere(input), { competitionRound: { seasonId: input.seasonId } }],
  } satisfies Prisma.LeagueMatchupWhereInput;
}

/**
 * A matchup that was scored and is no longer FINAL: a re-score while one of its AFL matches was not
 * final writes it back to LIVE, while its round and season stay finished. The scoring job re-scores it
 * until it is FINAL again. A matchup that was never scored has no score rows and is not one of these.
 */
export const REOPENED_MATCHUP = {
  status: { not: 'FINAL' },
  homeMemberId: { not: null },
  awayMemberId: { not: null },
  scores: { some: {} },
} satisfies Prisma.LeagueMatchupWhereInput;
