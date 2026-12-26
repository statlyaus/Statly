import { readStoredForfeit, type ForfeitSide } from '@/lib/leagues/forfeit';
import { prisma } from '@/lib/prisma';
import { findActiveSeasonDraft } from '@/server/draft/activeSeasonDraft';

interface TwoTeamMatchup {
  id: string;
  /** `REGULAR` or `FINALS`. */
  phase: string;
  status: string;
  homeMemberId: string;
  awayMemberId: string;
}

/**
 * The round's forfeited matchups, by matchup id (docs/product/league-competition-rules.md).
 *
 * - A FINAL matchup keeps the forfeit it was scored with, whatever players the team has now.
 * - Any other matchup is forfeited by a side with no lineup players and no roster rows, or whose whole
 *   squad joined too late to play the round (`nobodyEligible`, from `ensureDefaultLineups`), once the
 *   active season's draft is COMPLETED. The caller applies it only when the round's AFL matches are
 *   all final.
 * - A final is also forfeited by a side that has left the league, whatever players it still holds. In
 *   the regular season such a team keeps playing its fixtures.
 *
 * Any other side in the league with roster rows but no lineup is a data error, so it forfeits nothing and its
 * matchup is left out, whatever the other side is. Call this after the default lineups have been made.
 */
export async function loadRoundForfeits({
  leagueId,
  matchups,
  hasLineupPlayers,
  isInLeague,
  nobodyEligible,
}: {
  leagueId: string;
  matchups: readonly TwoTeamMatchup[];
  hasLineupPlayers: (memberId: string) => boolean;
  isInLeague: (memberId: string) => boolean;
  nobodyEligible: ReadonlySet<string>;
}): Promise<Map<string, ForfeitSide>> {
  const finalMatchups = matchups.filter((matchup) => matchup.status === 'FINAL');
  const openMatchups = matchups.filter((matchup) => matchup.status !== 'FINAL');
  const [stored, emptyMemberIds] = await Promise.all([
    loadStoredForfeits(finalMatchups),
    findEmptyTeams(
      leagueId,
      openMatchups
        .flatMap((matchup) => [matchup.homeMemberId, matchup.awayMemberId])
        .filter((memberId) => !hasLineupPlayers(memberId)),
      nobodyEligible
    ),
  ]);

  const forfeits = new Map(stored);
  for (const { id, phase, homeMemberId, awayMemberId } of openMatchups) {
    const cannotPlay = (memberId: string) =>
      emptyMemberIds.has(memberId) || (phase === 'FINALS' && !isInLeague(memberId));
    const homeOut = cannotPlay(homeMemberId);
    const awayOut = cannotPlay(awayMemberId);
    if (homeOut && awayOut) forfeits.set(id, 'both');
    else if (homeOut && hasLineupPlayers(awayMemberId)) forfeits.set(id, 'home');
    else if (awayOut && hasLineupPlayers(homeMemberId)) forfeits.set(id, 'away');
  }
  return forfeits;
}

async function loadStoredForfeits(
  matchups: readonly TwoTeamMatchup[]
): Promise<Array<[string, ForfeitSide]>> {
  if (matchups.length === 0) return [];
  const scores = await prisma.leagueMatchupScore.findMany({
    where: { matchupId: { in: matchups.map((matchup) => matchup.id) } },
    select: { matchupId: true, memberId: true, categoriesJson: true },
  });
  return matchups.flatMap((matchup) => {
    // The home team's row is stored from the home side; the away team's is its mirror.
    const homeScore = scores.find(
      (score) => score.matchupId === matchup.id && score.memberId === matchup.homeMemberId
    );
    const forfeit = readStoredForfeit(homeScore?.categoriesJson);
    return forfeit ? [[matchup.id, forfeit] satisfies [string, ForfeitSide]] : [];
  });
}

/** Of these teams, those with nobody who could play, in a league whose draft is finished. */
async function findEmptyTeams(
  leagueId: string,
  memberIds: string[],
  nobodyEligible: ReadonlySet<string>
): Promise<Set<string>> {
  if (memberIds.length === 0) return new Set();
  const [draft, rosterRows] = await Promise.all([
    findActiveSeasonDraft(prisma, leagueId, { status: true }),
    prisma.leagueRosterPlayer.findMany({
      where: { leagueId, memberId: { in: memberIds } },
      select: { memberId: true },
      distinct: ['memberId'],
    }),
  ]);
  if (draft?.status !== 'COMPLETED') return new Set();
  const rostered = new Set(rosterRows.map((row) => row.memberId));
  return new Set(
    memberIds.filter((memberId) => !rostered.has(memberId) || nobodyEligible.has(memberId))
  );
}
