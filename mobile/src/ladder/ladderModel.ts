import { bracketName } from '~/matchup/matchupModel';
import { ordinal, plural } from '~/lib/words';

import type { FinalsMatchup, LadderTeam, StandingsAnswer, TeamRosterAnswer } from './ladderTypes';

export const recordWords = (team: Pick<LadderTeam, 'wins' | 'losses' | 'draws'>): string =>
  `${team.wins} won, ${team.losses} lost, ${team.draws} drawn`;

export function streakWords(streak: LadderTeam['streak']): string | null {
  if (!streak) return null;
  if (streak.count === 1) {
    return { W: 'Won last round', L: 'Lost last round', D: 'Drew last round' }[streak.result];
  }
  return `${{ W: 'Won', L: 'Lost', D: 'Drew' }[streak.result]} last ${streak.count}`;
}

export function finalsWords(finals: LadderTeam['finals']): string | null {
  if (!finals) return null;
  if (finals.status === 'CLINCHED') return 'Into finals';
  if (finals.status === 'OUT') return 'Out of finals';
  const chance = Math.round(finals.chance * 100);
  // A rounded 0 or 100 would claim what is not settled yet.
  if (chance <= 0) return 'Under 1% for finals';
  if (chance >= 100) return 'Over 99% for finals';
  return `${chance}% for finals`;
}

export function spokenTeam(team: LadderTeam, isYours: boolean, eachCategory: boolean): string {
  return [
    `${ordinal(team.rank)}, ${team.teamName}${isYours ? ', your team' : ''}`,
    recordWords(team),
    eachCategory
      ? null
      : `${plural(team.categoryWins, 'category', 'categories')} won, ${team.categoryLosses} lost`,
    streakWords(team.streak),
    finalsWords(team.finals),
  ]
    .filter(Boolean)
    .join('. ');
}

export function ladderStatus(data: StandingsAnswer): string {
  const last = data.completedRounds.at(-1);
  return [
    last === undefined ? 'No rounds finished yet' : `After Round ${last}`,
    data.liveRound === null ? null : `Round ${data.liveRound} is live and not counted yet`,
  ]
    .filter(Boolean)
    .join('. ');
}

export function finalsLine(matchup: FinalsMatchup): { title: string; score: string | null } {
  return {
    title: `${matchup.homeTeamName ?? 'To be decided'} v ${matchup.awayTeamName ?? 'To be decided'}`,
    score:
      matchup.status === 'SCHEDULED'
        ? null
        : `${matchup.homeCategoryWins}–${matchup.awayCategoryWins}`,
  };
}

export const finalsTitle = (matchup: FinalsMatchup): string => bracketName(matchup.bracketKey);

export function roleWord(role: string | undefined): string | null {
  if (role === 'owner') return 'Commissioner';
  if (role === 'admin') return 'Co-commissioner';
  return null;
}

const POSITIONS = [
  { code: 'DEF', title: 'Defenders' },
  { code: 'MID', title: 'Midfielders' },
  { code: 'RUC', title: 'Rucks' },
  { code: 'FWD', title: 'Forwards' },
] as const;

type RosterPlayer = TeamRosterAnswer['players'][number];

/** Players under the first position they are listed in, back line to forward line. */
export function groupByPosition(
  players: readonly RosterPlayer[]
): { title: string; players: RosterPlayer[] }[] {
  const codeOf = (player: RosterPlayer) => {
    const first = player.position.toUpperCase().split(/[^A-Z]+/)[0];
    return first === 'RUCK' ? 'RUC' : first;
  };
  const known = POSITIONS.map(({ code, title }) => ({
    title,
    players: players.filter((player) => codeOf(player) === code),
  }));
  const placed = new Set(known.flatMap((group) => group.players));
  return [
    ...known,
    { title: 'No position listed', players: players.filter((player) => !placed.has(player)) },
  ].filter((group) => group.players.length > 0);
}
