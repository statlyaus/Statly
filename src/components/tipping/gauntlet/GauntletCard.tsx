import Link from 'next/link';
import type { ReactElement } from 'react';

import { badgeStyles, buttonStyles, noTilt } from '@/components/ui/controlStyles';
import StatlyIcon from '@/components/ui/StatlyIcon';
import { getTeamName } from '@/lib/teamLogos';
import { cn } from '@/lib/utils';
import type { GauntletCard as GauntletCardData } from '@/server/tipping/gauntletView';

import { formatDeadline, roundLabel } from '../tippingFormat';
import { count, decidingText, gauntletHref, outText, winnerNames } from './gauntletCopy';

function inText(card: GauntletCardData, round: string): string {
  const { pick, pickBy } = card;
  if (!pick || pick.outcome === 'moved') {
    const moved = pick
      ? `${getTeamName(pick.club)}’s match moved to another round, so you have ${getTeamName(pick.club)} back. `
      : '';
    if (!pickBy) return `${moved}You have no club to pick in ${round}, so you stay in.`;
    const due = `${moved}Pick a club for ${round} before ${formatDeadline(pickBy)}`;
    return pick ? `${due}.` : `${due}, or you are out.`;
  }
  const club = getTeamName(pick.club);
  const by = pick.margin ? ` by ${pick.margin}` : '';
  switch (pick.outcome) {
    case 'won':
      return `${club} won${by} in ${round}. You are still in.`;
    case 'drew':
      return `${club} drew in ${round}. You are still in.`;
    case 'void':
      return `${club}’s ${round} match was abandoned. You are still in.`;
    case 'pending':
      return `${club} is your ${round} pick and the match ${
        pick.resultLate ? 'has no result yet' : 'is on now'
      }. Win or draw and you stay in.`;
    default:
      return `${club} is your ${round} pick.${
        pick.startTimeUtc ? ` You can change it until ${formatDeadline(pick.startTimeUtc)}.` : ''
      }`;
  }
}

function cardParts(card: GauntletCardData, round: string): { badge: string; text: string } {
  const left =
    card.entrants === 0
      ? 'Nobody entered.'
      : card.entrants === 1
        ? 'Only one player entered.'
        : `${count(card.stillIn)} of ${count(card.entrants)} players ${card.stillIn === 1 ? 'is' : 'are'} still in.`;
  switch (card.phase) {
    case 'entry':
      return {
        badge: 'Entries open',
        text: `Pick a club to win ${round} and you are in.${
          card.pickBy ? ` Entries close at ${formatDeadline(card.pickBy)}.` : ''
        }`,
      };
    case 'out':
      return {
        badge: 'Out',
        text: `${card.out ? outText(card.out) : 'You are out of this Gauntlet.'} ${left}`,
      };
    case 'closed':
      return { badge: 'Entries closed', text: `Entries for ${card.season} have closed. ${left}` };
    case 'deciding':
      return {
        badge: 'Finished',
        text: `${card.out ? `${outText(card.out)} ` : ''}${decidingText(round)}`,
      };
    case 'finished':
      return {
        badge: 'Finished',
        text: `${winnerNames(card.winners)} won the ${card.season} Gauntlet.`,
      };
    default:
      return { badge: 'You are in', text: inText(card, round) };
  }
}

/** The Gauntlet beside the tip sheet. Its round is the Gauntlet's own, not the sheet's. */
export function GauntletCard({ card }: { readonly card: GauntletCardData }): ReactElement | null {
  if (card.phase === 'no-fixture' || card.round === null) return null;
  const { badge, text } = cardParts(card, roundLabel(card.round));
  const needsPick =
    card.phase === 'entry' ||
    (card.phase === 'in' &&
      card.pickBy !== null &&
      (card.pick === null || card.pick.outcome === 'moved'));
  return (
    <section
      aria-labelledby="gauntlet-rail-heading"
      className="ground-white border border-border bg-card p-5"
    >
      <div className="flex items-center justify-between gap-2">
        <h2
          id="gauntlet-rail-heading"
          className="heading-card inline-flex items-center gap-1.5 text-foreground"
        >
          <StatlyIcon name="bolt" className="size-4" />
          <span>The Gauntlet</span>
        </h2>
        <span className={badgeStyles({ tone: 'muted', size: 'xs' })}>{badge}</span>
      </div>
      <p className="mt-2 font-sans text-xs leading-relaxed text-muted-foreground">{text}</p>
      <Link
        href={gauntletHref(card.season)}
        className={cn(buttonStyles({ size: 'sm' }), noTilt, 'mt-3 w-full max-md:min-h-11')}
      >
        {needsPick ? 'Pick a club' : 'Open the Gauntlet'}
      </Link>
    </section>
  );
}
