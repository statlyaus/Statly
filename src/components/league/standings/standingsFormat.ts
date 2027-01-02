import type { CategoryResult } from '@/components/scores/MatchupScore';
import type { SeasonChampion } from '@/server/leagues/seasonChampion';
import type { LeagueStandingsHistory } from '@/server/leagues/standingsHistoryLoader';
import type {
  ResultLetter,
  StandingsTeam,
  TeamRoundResult,
} from '@/server/leagues/standingsHistory';

export type StandingsData = LeagueStandingsHistory & { viewerMemberId: string | null };
export type { ResultLetter, StandingsTeam, TeamRoundResult };

export const RESULT_TO_CHIP: Record<ResultLetter, CategoryResult> = {
  W: 'won',
  L: 'lost',
  D: 'drawn',
};

export const RESULT_WORD: Record<ResultLetter, string> = { W: 'won', L: 'lost', D: 'drew' };

export interface LadderSpot {
  rank: number;
  /** An imported team nobody has claimed yet, or null when anyone can take the spot. */
  teamName: string | null;
}

/** The ladder's empty places, numbered on from the last team. */
export function openSpotsOf(data: Pick<StandingsData, 'teams' | 'openSpots'>): LadderSpot[] {
  return (data.openSpots ?? []).map(({ teamName }, index) => ({
    rank: data.teams.length + index + 1,
    teamName,
  }));
}

/** Whether the ladder has a finished or live round, so places and records mean something. */
export function seasonStarted(data: Pick<StandingsData, 'completedRounds' | 'liveRound'>): boolean {
  return data.completedRounds.length > 0 || data.liveRound !== null;
}

/** ".750" style, as ladders print it. */
export function formatPct(value: number | null): string {
  if (value === null) return '–';
  if (value >= 1) return '1.000';
  return value.toFixed(3).replace(/^0/, '');
}

export function formatGamesBack(value: number): string {
  if (value <= 0) return '–';
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

export function formatRecord(wins: number, losses: number, draws: number): string {
  return `${wins}–${losses}${draws ? `–${draws}` : ''}`;
}

export function formatStreak(streak: StandingsTeam['streak']): string {
  return streak ? `${streak.result}${streak.count}` : '–';
}

/** Streaks sort wins high, losses low. */
export function streakValue(streak: StandingsTeam['streak']): number {
  if (!streak) return 0;
  return streak.result === 'W' ? streak.count : streak.result === 'L' ? -streak.count : 0;
}

/** The Match Centre on a round, and on one of its matchups when `matchupId` is given. */
export function matchCentreHref(leagueId: string, round: number, matchupId?: string): string {
  const matchup = matchupId ? `&matchup=${encodeURIComponent(matchupId)}` : '';
  return `/leagues/${encodeURIComponent(leagueId)}?tab=matchups&round=${round}${matchup}`;
}

/** "won 6–3 v Hard Ball Gets", "live 3–2 v …", "bye". */
export function describeResult(result: TeamRoundResult, opponentName: string | null): string {
  if (result.status === 'BYE') return 'bye';
  const versus = opponentName ? ` v ${opponentName}` : '';
  const score = `${result.categoriesFor}–${result.categoriesAgainst}`;
  if (result.result) return `${RESULT_WORD[result.result]} ${score}${versus}`;
  if (result.status === 'LIVE') return `live ${score}${versus}`;
  return `plays${versus || ' opponent to be confirmed'}`;
}

/** How a season was decided, or why it has no premier. */
export const CHAMPION_NOTE: Record<SeasonChampion['outcome'], string> = {
  GRAND_FINAL_WINNER: 'Won the Grand Final',
  HIGHER_SEED: 'Grand Final drawn, won as the higher seed',
  GRAND_FINAL_FORFEITED: 'Grand Final forfeited by both teams',
  LADDER_LEADER: 'Finished first on the ladder, with no finals series',
  GRAND_FINAL_DRAWN:
    'The Grand Final was drawn. No premier is named because the finals seeds could not be read.',
  GRAND_FINAL_NOT_PLAYED: 'The Grand Final was not played, so there is no premier.',
};

/**
 * The premier of the current season, once its Grand Final is final, for Standings and Overview. Null
 * until then, and when a drawn Grand Final has no seeds to decide it.
 */
export function premierOf(data: Pick<StandingsData, 'champion' | 'finalsMatchups'> | null) {
  const grandFinal = data?.finalsMatchups?.find((matchup) => matchup.bracketKey === 'GF');
  const champion = data?.champion;
  if (!grandFinal || !champion?.memberId) return null;
  const teamName =
    champion.memberId === grandFinal.homeMemberId
      ? grandFinal.homeTeamName
      : grandFinal.awayTeamName;
  if (!teamName) return null;
  return {
    teamName,
    grandFinal,
    note:
      champion.outcome === 'HIGHER_SEED' || champion.outcome === 'GRAND_FINAL_FORFEITED'
        ? CHAMPION_NOTE[champion.outcome]
        : undefined,
  };
}
