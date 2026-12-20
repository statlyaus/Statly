import { prisma } from '@/lib/prisma';

/**
 * Days after a round starts that a FINAL regular-season round is still re-scored for an AFL stat
 * correction. The stats ETL re-reads only the season's latest round, so a correction reaches
 * `PlayerMatchStat` while the round is the latest one, about a week; 14 days covers long rounds and
 * byes with room to spare, and an older round (or season) is never touched.
 */
export const FINAL_ROUND_STAT_CORRECTION_WINDOW_DAYS = 14;

/**
 * A stat row written this long before a round was finalised still counts as changed after it. The
 * ETL stamps a row before its transaction commits, so a write that committed just after the scoring
 * run read the stats can carry a time a moment before the round's `finalizedAt`. A late match costs
 * at most one extra re-score, which writes nothing to the audit when the result is unchanged. It
 * assumes a league is scored within minutes of the run reading its AFL round's stats (one read per
 * run, shared by every league).
 */
const STAT_WRITE_MARGIN_MS = 10 * 60 * 1000;

export type FinalRoundWithCorrectedStats = {
  leagueId: string;
  round: number;
  startsAt: Date | null;
  season: number;
};

/**
 * FINAL regular-season rounds whose AFL round has a `PlayerMatchStat` row written after the round's
 * matchups were finalised (the ETL rewrites a row only when its source checksum changes), for the
 * league's active season and current fixture version, started within the correction window. A
 * re-score stamps the matchups' `finalizedAt` again, so a round is picked once per correction.
 * Finals rounds are never selected: their winners advance a frozen bracket (#1917).
 */
export async function findFinalRoundsWithCorrectedStats(
  now: Date
): Promise<FinalRoundWithCorrectedStats[]> {
  const rounds = await prisma.leagueCompetitionRound.findMany({
    where: {
      status: 'FINAL',
      phase: 'REGULAR',
      aflRound: { not: null },
      startsAt: {
        gte: new Date(
          now.getTime() - FINAL_ROUND_STAT_CORRECTION_WINDOW_DAYS * 24 * 60 * 60 * 1000
        ),
        lte: now,
      },
      league: {
        settings: { competitionRulesVersion: { gt: 0 }, competitionStatus: { not: 'SETUP' } },
      },
    },
    select: {
      leagueId: true,
      round: true,
      aflRound: true,
      startsAt: true,
      seasonId: true,
      fixtureVersion: true,
      season: { select: { year: true } },
      league: {
        select: {
          activeSeasonId: true,
          settings: { select: { competitionRulesVersion: true } },
        },
      },
      matchups: {
        // The matchups a re-score stamps again; a matchup without both teams never is.
        where: {
          status: 'FINAL',
          finalizedAt: { not: null },
          homeMemberId: { not: null },
          awayMemberId: { not: null },
          scores: { some: {} },
        },
        select: { finalizedAt: true },
      },
    },
    orderBy: [{ leagueId: 'asc' }, { round: 'asc' }],
  });

  const lastStatWriteByAflRound = new Map<string, Date | null>();
  const corrected: FinalRoundWithCorrectedStats[] = [];
  for (const competitionRound of rounds) {
    const season = competitionRound.season?.year;
    const { aflRound } = competitionRound;
    const finalizedTimes = competitionRound.matchups.flatMap((matchup) =>
      matchup.finalizedAt ? [matchup.finalizedAt.getTime()] : []
    );
    if (
      season == null ||
      aflRound === null ||
      finalizedTimes.length === 0 ||
      competitionRound.seasonId !== competitionRound.league.activeSeasonId ||
      competitionRound.fixtureVersion !== competitionRound.league.settings.competitionRulesVersion
    ) {
      continue;
    }
    const key = `${season}:${aflRound}`;
    if (!lastStatWriteByAflRound.has(key)) {
      const { _max } = await prisma.playerMatchStat.aggregate({
        where: { season, roundNumber: aflRound },
        _max: { lastUpdatedAt: true },
      });
      lastStatWriteByAflRound.set(key, _max.lastUpdatedAt);
    }
    const lastStatWrite = lastStatWriteByAflRound.get(key);
    if (
      lastStatWrite &&
      lastStatWrite.getTime() > Math.min(...finalizedTimes) - STAT_WRITE_MARGIN_MS
    ) {
      corrected.push({
        leagueId: competitionRound.leagueId,
        round: competitionRound.round,
        startsAt: competitionRound.startsAt,
        season,
      });
    }
  }
  return corrected;
}
