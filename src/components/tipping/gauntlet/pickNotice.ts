import { getTeamName } from '@/lib/teamLogos';
import type { GauntletMatchOption } from '@/server/tipping/gauntletView';

import { formatDeadline, roundLabel } from '../tippingFormat';
import { count, type PlayableGauntlet } from './gauntletCopy';
import type { PickedClub } from './useGauntletPick';

export interface PickNotice {
  readonly tone: 'success' | 'deadline' | 'info';
  readonly text: string;
}

/** Counted the way the deadline is: a club picked ahead for a later round is still theirs to use. */
function hasClubToPick(match: GauntletMatchOption, round: number): boolean {
  const free = (usedInRound: number | null) => usedInRound === null || usedInRound > round;
  return (
    !match.started &&
    !match.abandoned &&
    (free(match.homeUsedInRound) || free(match.awayUsedInRound))
  );
}

/** The message above the picker: what is saved, or what is due and when. */
export function pickNotice(
  view: PlayableGauntlet,
  round: number,
  picked: PickedClub | null
): PickNotice {
  if (picked) {
    const until = picked.startTimeUtc
      ? ` You can change it until ${formatDeadline(picked.startTimeUtc)}.`
      : '';
    return {
      tone: 'success',
      text: `${getTeamName(picked.club)} picked for ${roundLabel(round)}.${until}`,
    };
  }
  const first = roundLabel(view.firstRound);
  if (view.phase === 'entry') {
    return round === view.round
      ? {
          tone: 'deadline',
          text: `Your ${first} pick is your entry. Make it before the first match starts at ${formatDeadline(view.entriesClose)}.`,
        }
      : { tone: 'info', text: `Make your ${first} pick first. It is your entry.` };
  }
  if (round !== view.round) {
    return {
      tone: 'info',
      text: `You are picking ahead for ${roundLabel(round)}. You can change this pick until its match starts.`,
    };
  }
  if (!view.pickBy) {
    return { tone: 'info', text: `You have no club to pick in ${roundLabel(round)}.` };
  }
  const by = formatDeadline(view.pickBy);
  if (view.pick?.outcome === 'moved') {
    const club = getTeamName(view.pick.club);
    return {
      tone: 'deadline',
      text: `${club}’s match moved to another round, so you have ${club} back. Pick again before ${by}.`,
    };
  }
  const left = view.matches.filter((match) => hasClubToPick(match, round));
  if (view.roundUnderWay && left.length <= 2) {
    return {
      tone: 'deadline',
      text:
        left.length === 1
          ? `Only one match is left to pick from. Pick before it starts at ${by}, or you are out.`
          : `Only ${count(left.length)} matches are left to pick from. Pick before the last one starts at ${by}, or you are out.`,
    };
  }
  const lastMatch = view.matches.at(-1)?.startTimeUtc === view.pickBy;
  return {
    tone: 'deadline',
    text: `Pick before ${lastMatch ? 'the last match starts at ' : ''}${by}, or you are out. You can only pick a club before its match starts.`,
  };
}
