import type {
  GauntletHistoryEntry,
  GauntletOutcome,
  GauntletResult,
  GauntletView,
  GauntletWinner,
} from '@/server/tipping/gauntletView';
import { getTeamName } from '@/lib/teamLogos';

import { formatLongDay, roundLabel } from '../tippingFormat';

/** A view with a fixture behind it, so its rounds and entry deadline are known. */
export type PlayableGauntlet = GauntletView & {
  readonly round: number;
  readonly firstRound: number;
  readonly entriesClose: string;
};

export function isPlayable(view: GauntletView): view is PlayableGauntlet {
  return (
    view.phase !== 'no-fixture' &&
    view.round !== null &&
    view.firstRound !== null &&
    view.entriesClose !== null
  );
}

/** A later round than the one in play, opened to pick ahead; null on the round in play. */
export function aheadRound(view: PlayableGauntlet): number | null {
  return view.pickerRound !== null && view.pickerRound !== view.round ? view.pickerRound : null;
}

/** True while the viewer can make or change a pick for the round in play. */
export function canPickNow(view: PlayableGauntlet): boolean {
  if (view.phase === 'entry') return true;
  if (view.phase !== 'in') return false;
  if (view.pick?.outcome === 'open') return true;
  return (view.pick === null || view.pick.outcome === 'moved') && view.pickBy !== null;
}

/** `round` opens a later round to pick ahead; without it the page shows the round in play. */
export function gauntletHref(season: number, round?: number): string {
  return `/tipping/gauntlet?season=${season}${round === undefined ? '' : `&round=${round}`}`;
}

export function count(value: number): string {
  return value.toLocaleString('en-AU');
}

/** Words for zero and one, numerals from 2 (style guide, "Numbers"). */
export function countOf(value: number, one: string, many: string): string {
  return value === 1 ? `one ${one}` : `${value === 0 ? 'no' : count(value)} ${many}`;
}

export function sentenceCase(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function signedMargin(entry: {
  readonly outcome: GauntletOutcome;
  readonly margin: number | null;
}): string {
  if (entry.margin === null || entry.margin === 0) return '0';
  return `${entry.outcome === 'lost' ? '−' : '+'}${entry.margin}`;
}

/** "Melbourne beat Brisbane by 2." for the match that put a player out, or null for a missed pick. */
export function lossText(entry: {
  readonly club: string | null;
  readonly opponent: string | null;
  readonly margin: number | null;
}): string | null {
  if (!entry.club) return null;
  const club = getTeamName(entry.club);
  const by = entry.margin === null ? '' : ` by ${entry.margin}`;
  return entry.opponent ? `${getTeamName(entry.opponent)} beat ${club}${by}` : `${club} lost${by}`;
}

export function outText(out: GauntletHistoryEntry): string {
  const loss = lossText(out);
  return `You went out in ${roundLabel(out.round)}. ${
    loss ? `${loss}.` : 'You did not make a pick before the last match started.'
  }`;
}

export function nextGauntletText(view: PlayableGauntlet, subject = 'The next Gauntlet'): string {
  return `${subject} starts in ${roundLabel(view.firstRound)} of ${view.season + 1}.`;
}

function nameList(names: readonly string[]): string {
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

/** Which matches the whole Gauntlet waits on, and what has to happen; null when none is late. */
export function waitingText(view: PlayableGauntlet): string | null {
  if (!view.waitingOn) return null;
  const { round, matches } = view.waitingOn;
  const names = matches.map(
    (match) =>
      `${getTeamName(match.homeTeam)} v ${getTeamName(match.awayTeam)} (${formatLongDay(match.startTimeUtc)})`
  );
  const until =
    matches.length === 1
      ? 'that match has a result or is recorded as abandoned'
      : 'those matches have results or are recorded as abandoned';
  return `${nameList(names)} in ${roundLabel(round)} still ${
    matches.length === 1 ? 'has no result' : 'have no results'
  }. Nobody can win the Gauntlet until ${until}.`;
}

/** The viewer's own match is one of those: it started hours ago, so it is not "on now". */
export function ownResultIsLate(view: PlayableGauntlet): boolean {
  const { pick, round, waitingOn } = view;
  return (
    pick?.outcome === 'pending' &&
    waitingOn?.round === round &&
    waitingOn.matches.some((match) => match.homeTeam === pick.club || match.awayTeam === pick.club)
  );
}

/** Winners as the subject of a sentence, the viewer first as "You"; a long list becomes a count. */
export function winnerNames(winners: readonly GauntletWinner[]): string {
  const youWon = winners.some((winner) => winner.isYou);
  if (winners.length > 3) {
    return youWon
      ? `You and ${count(winners.length - 1)} others`
      : `${count(winners.length)} players`;
  }
  const others = winners.filter((winner) => !winner.isYou).map((winner) => winner.name);
  return nameList(youWon ? ['You', ...others] : others);
}

function lastInText(view: PlayableGauntlet, result: GauntletResult): string {
  const youWon = result.winners.some((winner) => winner.isYou);
  const subject = `${winnerNames(result.winners)} ${youWon ? 'were' : 'was'}`;
  const won = `${subject} the last player in after ${roundLabel(result.round)}.`;
  const last = result.lastOut;
  if (!last) return won;
  const name = last.isYou ? 'You' : last.name;
  const loss = lossText(last);
  return `${won} ${name} ${loss ? `went out when ${loss}` : 'went out without a pick'}.`;
}

function onMarginText(result: GauntletResult): string {
  const { contenders, winners, runnerUp } = result;
  const round = roundLabel(result.round);
  const shared = winners.length > 1;
  const youWon = winners.some((winner) => winner.isYou);
  const names = winnerNames(winners);
  const start =
    result.how === 'margin'
      ? `The last ${count(contenders)} players ${contenders === 2 ? 'both' : 'all'} went out in ${round}`
      : `${count(contenders)} players were still in after ${round}, the last round that counts`;
  if (shared) {
    return `${start}. ${names} finished level on margin, so ${youWon ? 'you' : 'they'} share the win.`;
  }
  const outright = `${start}, so the highest margin wins.`;
  if (!runnerUp) return outright;
  const second = runnerUp.isYou ? 'you' : runnerUp.name;
  return `${outright} ${names} finished ${countOf(runnerUp.behind, 'point', 'points')} ahead of ${second}.`;
}

export function viewerOutRound(view: GauntletView): number | null {
  return view.out?.round ?? view.players.find((player) => player.isYou)?.outRound ?? null;
}

/** How the Gauntlet was won, and when the viewer went out if they did not win it. */
export function howWonText(view: PlayableGauntlet, result: GauntletResult): string {
  if (view.entrants === 1) {
    return `${winnerNames(result.winners)} ${result.winners[0]?.isYou ? 'were' : 'was'} the only player in this Gauntlet.`;
  }
  const how = result.how === 'last-in' ? lastInText(view, result) : onMarginText(result);
  const out = viewerOutRound(view);
  const youWon = result.winners.some((winner) => winner.isYou);
  return out === null || youWon || out === result.round
    ? how
    : `${how} You went out in ${roundLabel(out)}.`;
}
