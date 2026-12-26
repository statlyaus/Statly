import { viewerForfeitLine } from '@/lib/leagues/forfeit';
import { formatLeagueTime } from '@/lib/leagueTime';
import { formatCategoryValue } from '@/types/fantasyCategories';

import { plural } from '~/lib/words';
import type { CategoryResult } from '~/ui/ResultMark';

import type {
  MatchupAnswer,
  MatchupCard,
  MatchupCategory,
  MatchupPlayer,
  MatchupTeam,
  PlayerGame,
} from './matchupTypes';

export type Side = 'home' | 'away';

/** Scores can still move: a game is on, or the round has begun and is not final. */
export function roundUnderWay(data: MatchupAnswer, now: Date): boolean {
  if ([...data.matchups, ...data.leagueMatchups].some((matchup) => matchup.status === 'LIVE')) {
    return true;
  }
  const { roundContext: round } = data;
  return Boolean(round?.startsAt && round.status !== 'FINAL' && new Date(round.startsAt) <= now);
}

/** A matchup with two teams, seen from the left-hand one. */
export interface SidedMatchup {
  card: MatchupCard;
  left: Side;
  leftTeam: MatchupTeam;
  rightTeam: MatchupTeam;
  leftWins: number;
  rightWins: number;
  /** The left-hand team is the coach's own. */
  yours: boolean;
}

/** Puts the coach's own team on the left. Any other matchup keeps its home team there. */
export function sided(
  card: MatchupCard,
  isViewer: boolean,
  yourTeamName: string
): SidedMatchup | null {
  const { homeMember, awayMember } = card;
  if (!homeMember || !awayMember) return null;
  const left: Side = isViewer && awayMember.teamName === yourTeamName ? 'away' : 'home';
  const home = left === 'home';
  return {
    card,
    left,
    leftTeam: home ? homeMember : awayMember,
    rightTeam: home ? awayMember : homeMember,
    leftWins: home ? card.homeCategoryWins : card.awayCategoryWins,
    rightWins: home ? card.awayCategoryWins : card.homeCategoryWins,
    yours: isViewer && (home ? homeMember : awayMember).teamName === yourTeamName,
  };
}

export function resultLine(matchup: SidedMatchup): string {
  const { card, leftTeam, rightTeam, leftWins, rightWins, yours, left } = matchup;
  if (card.status === 'SCHEDULED') return 'Not started';
  if (card.forfeit) {
    if (yours) return viewerForfeitLine(card.forfeit, left);
    if (card.forfeit === 'both') return 'Both teams lost by forfeit';
    const winner = card.forfeit === left ? rightTeam : leftTeam;
    return `${winner.teamName} won by forfeit`;
  }
  const final = card.status === 'FINAL';
  const difference = leftWins - rightWins;
  const drawn = card.drawnCategories ? `, ${card.drawnCategories} drawn` : '';
  if (difference === 0) return `${final ? 'Drawn' : 'Level'}${drawn}`;
  const margin = plural(Math.abs(difference), 'category', 'categories');
  if (yours) {
    const verb = final ? (difference > 0 ? 'won' : 'lost') : difference > 0 ? 'lead' : 'trail';
    return `You ${verb} by ${margin}${drawn}`;
  }
  const leader = difference > 0 ? leftTeam : rightTeam;
  return `${leader.teamName} ${final ? 'won' : 'lead'} by ${margin}${drawn}`;
}

export interface CategoryLine {
  key: string;
  label: string;
  /** "Lower wins", where it does. */
  note: string | null;
  leftValue: string;
  rightValue: string;
  leftResult: CategoryResult;
  rightResult: CategoryResult;
}

export function categoryLines({ card, left }: SidedMatchup): CategoryLine[] {
  const right: Side = left === 'home' ? 'away' : 'home';
  const started = card.status !== 'SCHEDULED';
  const value = (row: MatchupCategory, side: Side) =>
    // Before the first game the server sends zeros that nobody has scored.
    started
      ? formatCategoryValue(side === 'home' ? row.homeValue : row.awayValue, row.category)
      : '–';
  const result = (row: MatchupCategory, side: Side): CategoryResult => {
    if (!started) return 'pending';
    // Neither team wins or draws anything when both forfeit, though the row says "draw".
    if (card.forfeit === 'both') return 'lost';
    return row.winner === 'draw' ? 'drawn' : row.winner === side ? 'won' : 'lost';
  };
  return card.categoryRows.map((row) => ({
    key: row.category,
    label: row.label,
    note: row.direction === 'LOW_WINS' ? 'Lower wins' : null,
    leftValue: value(row, left),
    rightValue: value(row, right),
    leftResult: result(row, left),
    rightResult: result(row, right),
  }));
}

const BRACKET_NAMES: Record<string, string> = {
  QF: 'Qualifying final',
  EF: 'Elimination final',
  SF: 'Semi final',
  PF: 'Preliminary final',
  GF: 'Grand Final',
};

/** `QF_1_V_4` is "Qualifying final, 1 v 4". */
export function bracketName(bracketKey: string | null | undefined): string {
  const [stage = '', first, versus, second] = (bracketKey ?? '').split('_');
  const name = BRACKET_NAMES[stage] ?? 'Final';
  if (versus === 'V' && first && second) return `${name}, ${first} v ${second}`;
  return first ? `${name} ${first}` : name;
}

export function whenLine(card: MatchupCard, timeZone: string, now: Date): string | null {
  if (card.status === 'FINAL') return null;
  if (card.status === 'LIVE') {
    return card.endsAt ? `Ends ${formatLeagueTime(card.endsAt, timeZone)}` : null;
  }
  if (!card.startsAt) return 'Start time to come';
  return new Date(card.startsAt) > now
    ? `Starts ${formatLeagueTime(card.startsAt, timeZone)}`
    : 'Scores show once the first AFL game starts';
}

export function gameLine(game: PlayerGame | undefined, timeZone: string): string | null {
  if (!game) return null;
  if (game.state === 'BYE') return 'Bye this round';
  const versus = `v ${game.opponent}`;
  switch (game.state) {
    case 'IN_PROGRESS':
      return `${versus}, playing now`;
    case 'ABANDONED':
      return `${versus}, abandoned`;
    case 'SCHEDULED':
      return `${versus}, ${game.startsAt ? formatLeagueTime(game.startsAt, timeZone, 'day') : 'time to come'}`;
    default: {
      const { points, opponentPoints } = game;
      if (points === null || opponentPoints === null) return `${versus}, full time`;
      const word = points > opponentPoints ? 'won' : points < opponentPoints ? 'lost' : 'drew';
      return `${versus}, ${word} ${points}–${opponentPoints}`;
    }
  }
}

/** No Losers leagues: what the club's result did to this player's numbers. */
export function clubEffectLine(player: MatchupPlayer): string | null {
  const effect = player.noLosers;
  if (!effect) return null;
  if (effect.status !== 'COUNTED') return 'Waiting on the club’s result';
  if (effect.multiplier === 0) return 'Counts for nothing: the club lost';
  if (effect.multiplier === 0.5) return 'Counts for half: the club drew';
  return null;
}

/** This round's numbers: abbreviated to read, spelled out to hear. */
export function roundStats(
  player: MatchupPlayer,
  categories: readonly MatchupCategory[]
): { shown: string; spoken: string } | null {
  if (!player.hasStats) return null;
  const labels = new Map(categories.map((row) => [row.category, row.label]));
  const known = player.categories.map((entry) => ({
    ...entry,
    text: formatCategoryValue(entry.value, entry.category),
  }));
  return {
    shown: known.map((entry) => `${entry.shortLabel}\u00a0${entry.text}`).join('  '),
    spoken: known
      .map(
        (entry) =>
          `${labels.get(entry.category) ?? entry.shortLabel} ${entry.value === null ? 'not recorded' : entry.text}`
      )
      .join(', '),
  };
}
