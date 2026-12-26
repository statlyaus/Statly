import { logger } from '@/lib/logger';
import { prisma } from '@/lib/prisma';
import { getRoundMatches } from '@/server/etl/etlRoundData';

import { IN_ACTIVE_SEASON, REOPENED_MATCHUP } from './activeSeason';
import { normalizeCompetitionRules } from './competitionRules';
import { findFinalRoundsWithCorrectedStats } from './finalRoundStatCorrections';
import { isRoundLineupLocked } from './lineupService';
import { normalizeRoundMatchStatus, type RawRoundMatch } from './liveStatsAdapter';
import { recalculateLeagueRoundMatchups } from './matchupReadModel';
import { withRoundEtlDataCache } from './roundEtlDataCache';

export interface ScheduledRoundScoringLeague {
  leagueId: string;
  rounds: Array<{ round: number; status: 'SCHEDULED' | 'LIVE' | 'FINAL'; recalculated: number }>;
  /** A round left to an overlapping run, which is scoring it; this run scored nothing in it. */
  stoodDownRound?: number;
  /** Set when a round failed or was refused; later rounds of this league wait for the next run. */
  error?: string;
}

/**
 * Hours after a round's last AFL match starts (or after the round starts, when no match times are
 * known) that the round may stay unscored before a run reports it as stalled. A match lasts about three
 * hours and the ETL loads its stats within a few more, so 12 hours leaves room for a slow load while
 * still alerting the morning after a round that cannot be scored.
 */
export const STALLED_ROUND_GRACE_HOURS = 12;

/**
 * Why a started round is still not FINAL past the grace period:
 * - `unavailable-stats`: its stats or match status are unavailable, usually a lineup player without
 *   totals (no reviewed Footywire link, or the ETL never loaded them).
 * - `afl-matches-not-final`: an AFL match of the round never reached a final status.
 * - `unresolved-matchups`: every AFL match is final but a matchup with two teams was not scored (a team
 *   that has players but no lineup, or no players before its draft is complete), so standings and
 *   finals seeding wait on it.
 */
export type StalledRoundReason =
  'unavailable-stats' | 'afl-matches-not-final' | 'unresolved-matchups' | 'afl-results-missing';

/**
 * A started round that is still not FINAL past the grace period. Every run reports it again until it
 * is scored.
 */
export interface StalledLeagueRound {
  leagueId: string;
  /** The AFL season year of the competition round. */
  season: number | null;
  round: number;
  status: 'SCHEDULED' | 'LIVE';
  /** When the grace period ended. */
  stalledSince: string;
  reason: StalledRoundReason;
  /** Lineup players with no stat totals, when the scoring service reported them. */
  missingPlayerIds: string[];
  /** For `afl-matches-not-final`: the AFL match uids not final yet. */
  aflMatchIdsNotFinal?: string[];
  /** For `unresolved-matchups`: the matchups with two teams left unscored. */
  unresolvedMatchupIds?: string[];
  /** For `afl-results-missing` (No Losers, BR-08): "Waiting on the result of {home} v {away}". */
  waitingOnResults?: string[];
}

/**
 * A league with started rounds that the run did not score. `no-rostered-players`: no team in the league
 * has a player and its draft is not complete (it published its competition but never drafted), so none
 * of its matchups can be scored. Reported on every run until it has drafted; it does not fail the run.
 * A drafted league whose teams have all dropped every player is scored: its matchups are forfeits.
 */
export interface SkippedScoringLeague {
  leagueId: string;
  reason: 'no-rostered-players';
}

export interface ScheduledRoundScoringRun {
  leagues: ScheduledRoundScoringLeague[];
  failedLeagueIds: string[];
  stalledRounds: StalledLeagueRound[];
  skippedLeagues: SkippedScoringLeague[];
}

/**
 * Keeps each published round's start time on the AFL fixture's first bounce.
 *
 * Publication reads the fixture once and is never repeated. So a round published before the fixture
 * was loaded (PENDING, no start time) gets its start here, with the same earliest-start rule and
 * SCHEDULED status that publication uses, and stays pending while its AFL matches are not loaded.
 * A SCHEDULED round that has not started yet follows the fixture when the AFL moves its first game:
 * earlier always (player move locks and the Thursday lock read this time), later only while its
 * lineups have not locked, so a move never reopens a locked round. A round that has started, locked
 * or finished keeps its start time. Only the league's current fixture version is touched.
 */
export async function refreshRoundStartTimes(now = new Date()): Promise<number> {
  const openRounds = await prisma.leagueCompetitionRound.findMany({
    where: {
      OR: [
        { status: 'PENDING', startsAt: null },
        { status: 'SCHEDULED', startsAt: { gt: now }, lockedAt: null },
      ],
      aflRound: { not: null },
      league: {
        settings: { competitionRulesVersion: { gt: 0 }, competitionStatus: { not: 'SETUP' } },
      },
    },
    select: {
      id: true,
      status: true,
      startsAt: true,
      lockedAt: true,
      fallbackLockAt: true,
      fixtureVersion: true,
      aflRound: true,
      season: { select: { year: true } },
      league: {
        select: {
          settings: { select: { competitionRulesVersion: true, competitionRulesJson: true } },
        },
      },
    },
  });

  const startsAtByAflRound = new Map<string, Date | null>();
  let updated = 0;
  for (const competitionRound of openRounds) {
    const { aflRound, startsAt: storedStartsAt } = competitionRound;
    const settings = competitionRound.league.settings;
    const year = competitionRound.season?.year;
    if (
      aflRound === null ||
      year == null ||
      competitionRound.fixtureVersion !== settings.competitionRulesVersion
    ) {
      continue;
    }
    const key = `${year}:${aflRound}`;
    if (!startsAtByAflRound.has(key)) {
      const matches = await getRoundMatches(year, aflRound);
      startsAtByAflRound.set(
        key,
        normalizeRoundMatchStatus(matches as unknown as RawRoundMatch[]).earliestStartAt
      );
    }
    const startsAt = startsAtByAflRound.get(key);
    if (!startsAt || startsAt.getTime() === storedStartsAt?.getTime()) continue;
    if (
      storedStartsAt &&
      startsAt > storedStartsAt &&
      isRoundLineupLocked(
        normalizeCompetitionRules(settings.competitionRulesJson, 'goals'),
        competitionRound,
        now
      )
    ) {
      continue;
    }

    const moved = await prisma.$transaction(async (tx) => {
      const round = await tx.leagueCompetitionRound.updateMany({
        where: {
          id: competitionRound.id,
          status: competitionRound.status,
          startsAt: storedStartsAt,
          lockedAt: null,
        },
        data: { status: 'SCHEDULED', startsAt },
      });
      if (round.count === 0) return false; // Changed by another run since it was read.
      await tx.leagueMatchup.updateMany({
        where: { competitionRoundId: competitionRound.id, startsAt: storedStartsAt },
        data: { startsAt },
      });
      return true;
    });
    if (moved) updated += 1;
  }

  if (updated > 0) logger.info('Updated official round start times', { rounds: updated });
  return updated;
}

/**
 * Rescores every round of a published competition that has started and is not FINAL, after
 * bringing round start times in line with the AFL fixture (`refreshRoundStartTimes`).
 *
 * It calls the same recalculation as the commissioner route, always with `finalize: false`, so a round
 * becomes FINAL only when `recalculateLeagueRoundMatchups` itself decides it: every AFL match of the
 * round is final and every matchup with two teams was scored. Rerunning it rewrites the same scores,
 * and a FINAL round is selected again only while it holds a demoted matchup: a commissioner re-score
 * run before every AFL match was final again writes a scored matchup back to LIVE while its round
 * stays FINAL (owner decision E5). Nothing else would ever re-finalise that matchup, and a
 * Bloodsucker bite on it stays suspended, freezing the victim (#1343). Such a round is rescored each
 * run until the matchup is FINAL again; its failure never stops the league's later rounds. A FINAL
 * regular-season round whose AFL stats were corrected after it was finalised is rescored the same way
 * (`findFinalRoundsWithCorrectedStats`), within its correction window; each changed result is
 * audited by the recalculation.
 *
 * A round that stays open is not a league failure (later rounds still score), but once it is still not
 * FINAL past `STALLED_ROUND_GRACE_HOURS` it is returned in `stalledRounds` with its `reason` and logged
 * as an error, so the cron run reports a failure instead of a success. A league where no team has a
 * player and the draft is not complete is not scored at all: it is returned in `skippedLeagues` and
 * logged as a warning.
 */
export async function scoreStartedLeagueRounds(
  now = new Date(),
  recalculate: typeof recalculateLeagueRoundMatchups = recalculateLeagueRoundMatchups
): Promise<ScheduledRoundScoringRun> {
  await refreshRoundStartTimes(now);

  const startedRounds = await prisma.leagueCompetitionRound.findMany({
    where: {
      OR: [
        { status: { notIn: ['FINAL', 'NO_MATCHUP'] } },
        // A FINAL round holding a matchup that was scored and is no longer FINAL. A matchup that
        // was never scored (a team with no lineup) has no score rows and is left to
        // docs/runbooks/unscored-finalized-matchups.md.
        {
          status: 'FINAL',
          matchups: {
            some: REOPENED_MATCHUP,
          },
        },
      ],
      // A round with no official start time stays pending; the job never guesses one.
      startsAt: { lte: now },
      league: {
        settings: { competitionRulesVersion: { gt: 0 }, competitionStatus: { not: 'SETUP' } },
      },
    },
    select: {
      leagueId: true,
      round: true,
      status: true,
      startsAt: true,
      season: { select: { year: true } },
      fixtureVersion: true,
      league: { select: { settings: { select: { competitionRulesVersion: true } } } },
    },
    orderBy: [{ leagueId: 'asc' }, { round: 'asc' }],
  });

  const roundsByLeagueId = new Map<
    string,
    Array<{ round: number; startsAt: Date | null; season: number | null; recovering: boolean }>
  >();
  for (const competitionRound of startedRounds) {
    // Recalculation reads the league's current fixture version only.
    if (
      competitionRound.fixtureVersion !== competitionRound.league.settings.competitionRulesVersion
    ) {
      continue;
    }
    const rounds = roundsByLeagueId.get(competitionRound.leagueId) ?? [];
    rounds.push({
      round: competitionRound.round,
      startsAt: competitionRound.startsAt,
      season: competitionRound.season?.year ?? null,
      recovering: competitionRound.status === 'FINAL',
    });
    roundsByLeagueId.set(competitionRound.leagueId, rounds);
  }
  const correctedRounds = await findFinalRoundsWithCorrectedStats(now);
  for (const { leagueId, round, startsAt, season } of correctedRounds) {
    const rounds = roundsByLeagueId.get(leagueId) ?? [];
    if (rounds.some((listed) => listed.round === round)) continue;
    rounds.push({ round, startsAt, season, recovering: true });
    rounds.sort((a, b) => a.round - b.round);
    roundsByLeagueId.set(leagueId, rounds);
  }

  // A league that published its competition but never drafted has no players on any roster, so its
  // rounds can never be scored. Reporting each one as stalled would fail every run for every league.
  const rosteredLeagueIds = new Set(
    (
      await prisma.leagueRosterPlayer.findMany({
        where: { leagueId: { in: [...roundsByLeagueId.keys()] } },
        select: { leagueId: true },
        distinct: ['leagueId'],
      })
    ).map((row) => row.leagueId)
  );
  // Once drafted, a league with no players is one whose teams dropped them all: they forfeit.
  const emptyLeagueIds = [...roundsByLeagueId.keys()].filter((id) => !rosteredLeagueIds.has(id));
  const draftedLeagueIds = new Set(
    emptyLeagueIds.length > 0
      ? (
          await prisma.draft.findMany({
            where: { ...IN_ACTIVE_SEASON, leagueId: { in: emptyLeagueIds }, status: 'COMPLETED' },
            select: { leagueId: true },
          })
        ).map((draft) => draft.leagueId)
      : []
  );
  const skippedLeagues: SkippedScoringLeague[] = [];
  for (const [leagueId, rounds] of roundsByLeagueId) {
    if (rosteredLeagueIds.has(leagueId) || draftedLeagueIds.has(leagueId)) continue;
    roundsByLeagueId.delete(leagueId);
    skippedLeagues.push({ leagueId, reason: 'no-rostered-players' });
    logger.warn('Scheduled round scoring skipped a league with no rostered players', {
      leagueId,
      rounds: rounds.map(({ round }) => round),
    });
  }

  const leagues: ScheduledRoundScoringLeague[] = [];
  const stalledRounds: StalledLeagueRound[] = [];
  await withRoundEtlDataCache(async () => {
    // One league at a time, so a failure in one league never stops the others.
    for (const [leagueId, rounds] of roundsByLeagueId) {
      const league: ScheduledRoundScoringLeague = { leagueId, rounds: [] };
      leagues.push(league);
      for (const { round, startsAt, season, recovering } of rounds) {
        try {
          const result = await recalculate({ leagueId, round, finalize: false });
          if (!result) break; // The league was deleted after the rounds were read.
          if ('blocked' in result && result.blocked === 'OVERTAKEN_BY_ANOTHER_RUN') {
            league.stoodDownRound = round;
            logger.info('Scheduled round scoring stood down for an overlapping run', {
              leagueId,
              round,
            });
            break;
          }
          if ('blocked' in result) {
            // See docs/runbooks/unscored-finalized-matchups.md.
            league.error = result.blocked;
            logger.error('Scheduled round scoring failed for a league', {
              leagueId,
              round,
              error: result.blocked,
              unscoredMatchupIds: result.unscoredMatchupIds,
            });
            // A FINAL round being recovered is behind the league's live rounds: they still score.
            if (recovering) continue;
            break;
          }
          league.rounds.push({ round, status: result.status, recalculated: result.recalculated });
          if (result.status !== 'FINAL') {
            const stalledSince = stalledRoundDeadline(startsAt, result.roundStatus.matches);
            if (stalledSince && stalledSince <= now) {
              const stalled: StalledLeagueRound = {
                leagueId,
                season,
                round,
                status: result.status,
                stalledSince: stalledSince.toISOString(),
                ...stalledRoundCause(result),
              };
              stalledRounds.push(stalled);
              // League, round and reason in the message: each stalled round is its own Sentry issue.
              logger.error(stalledRoundMessage(stalled), { ...stalled });
            }
          }
        } catch (error) {
          league.error = error instanceof Error ? error.message : String(error);
          logger.error('Scheduled round scoring failed for a league', {
            leagueId,
            round,
            error: league.error,
          });
          if (recovering) continue;
          break;
        }
      }
    }
  });

  return {
    leagues,
    failedLeagueIds: leagues.flatMap((league) => (league.error ? [league.leagueId] : [])),
    stalledRounds,
    skippedLeagues,
  };
}

function stalledRoundMessage(stalled: StalledLeagueRound): string {
  return `Round scoring stalled: league ${stalled.leagueId}, season ${stalled.season ?? 'unknown'}, round ${stalled.round} (${stalled.reason})`;
}

/** Why a recalculated round that is not FINAL is still open. */
function stalledRoundCause(result: {
  roundStatus: {
    hasUnavailableStatus: boolean;
    allFinal: boolean;
    matches: ReadonlyArray<{ matchId: string | null; status: string }>;
  };
  missingPlayerIds?: string[];
  unresolvedMatchupIds?: string[];
  waitingOnResults?: string[];
}): Pick<
  StalledLeagueRound,
  | 'reason'
  | 'missingPlayerIds'
  | 'aflMatchIdsNotFinal'
  | 'unresolvedMatchupIds'
  | 'waitingOnResults'
> {
  if (result.roundStatus.hasUnavailableStatus) {
    return { reason: 'unavailable-stats', missingPlayerIds: result.missingPlayerIds ?? [] };
  }
  if (!result.roundStatus.allFinal) {
    return {
      reason: 'afl-matches-not-final',
      missingPlayerIds: [],
      aflMatchIdsNotFinal: result.roundStatus.matches.flatMap((match) =>
        match.status !== 'final' && match.matchId ? [match.matchId] : []
      ),
    };
  }
  if (result.waitingOnResults?.length) {
    return {
      reason: 'afl-results-missing',
      missingPlayerIds: [],
      waitingOnResults: result.waitingOnResults,
    };
  }
  return {
    reason: 'unresolved-matchups',
    missingPlayerIds: [],
    unresolvedMatchupIds: result.unresolvedMatchupIds ?? [],
  };
}

/** The end of the grace period: after the last known match start, else after the round start. */
function stalledRoundDeadline(
  roundStartsAt: Date | null,
  matches: ReadonlyArray<{ startsAt: Date | null }>
): Date | null {
  const lastMatchStart = Math.max(
    ...matches.flatMap((match) => (match.startsAt ? [match.startsAt.getTime()] : []))
  );
  const base = Number.isFinite(lastMatchStart) ? lastMatchStart : roundStartsAt?.getTime();
  return base === undefined ? null : new Date(base + STALLED_ROUND_GRACE_HOURS * 60 * 60 * 1000);
}
