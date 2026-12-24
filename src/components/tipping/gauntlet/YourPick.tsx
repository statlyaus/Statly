import Link from 'next/link';
import type { ReactElement } from 'react';

import { ClubSquare } from '@/components/ui/ClubSquare';
import { badgeStyles, textLinkStyles } from '@/components/ui/controlStyles';
import { getTeamName } from '@/lib/teamLogos';
import { cn } from '@/lib/utils';

import { formatMatchTime, roundLabel } from '../tippingFormat';
import { countOf, gauntletHref, ownResultIsLate, type PlayableGauntlet } from './gauntletCopy';
import { card, heading, smallText } from './gauntletStyles';

/** The two grounds people call "the"; other venues read without it. */
function atVenue(venue: string): string {
  return /^[MS]\.?C\.?G\.?$/.test(venue) ? `the ${venue}` : venue;
}

/** The viewer's pick once its match has started, or can no longer be changed. */
export function YourPick({ view }: { readonly view: PlayableGauntlet }): ReactElement | null {
  const { pick } = view;
  if (!pick) return null;
  const club = getTeamName(pick.club);
  const match = view.matches.find(
    (option) =>
      option.startTimeUtc === pick.startTimeUtc &&
      (option.homeTeam === pick.club || option.awayTeam === pick.club)
  );
  const opponent =
    match === undefined
      ? view.history.find((entry) => entry.round === view.round)?.opponent
      : match.homeTeam === pick.club
        ? match.awayTeam
        : match.homeTeam;
  const by = pick.margin ? ` by ${countOf(pick.margin, 'point', 'points')}` : '';

  let badge = 'Locked in';
  let text: string;
  switch (pick.outcome) {
    case 'won':
      text = `${club} won${by}. You stay in.`;
      break;
    case 'drew':
      text = 'The match was a draw. You stay in.';
      break;
    case 'void':
      badge = 'Abandoned';
      text = `The match was abandoned. You stay in and get ${club} back. It adds nothing to your margin.`;
      break;
    case 'moved':
      badge = 'Moved';
      text = `The match moved to another round. It is too late to pick again, so you stay in and get ${club} back.`;
      break;
    default:
      if (ownResultIsLate(view)) {
        text = 'The match has no result yet. Win or draw and you stay in.';
        break;
      }
      text = `In play${match?.venue ? ` at ${atVenue(match.venue)}` : ''}${
        pick.startTimeUtc ? `, started ${formatMatchTime(pick.startTimeUtc)}` : ''
      }. Win or draw and you stay in.`;
  }

  return (
    <section aria-labelledby="your-pick-heading" className={card}>
      <div className="flex items-center justify-between gap-2">
        <h2 id="your-pick-heading" className={heading}>
          Your pick
        </h2>
        <span className={badgeStyles({ tone: 'muted' })}>{badge}</span>
      </div>
      <p className="mt-4 font-display text-[1.75rem] font-black leading-none tracking-[-0.03em]">
        {club}
      </p>
      {opponent && pick.outcome !== 'moved' ? (
        <p className="mt-3 flex items-center gap-2 font-display text-sm font-bold">
          <ClubSquare club={pick.club} />
          <span className="font-sans font-normal text-muted-foreground">v</span>
          <ClubSquare club={opponent} />
        </p>
      ) : null}
      <p className={cn(smallText, 'mt-3')}>{text}</p>
      {view.nextRound !== null ? (
        <Link
          href={gauntletHref(view.season, view.nextRound)}
          className={cn(
            textLinkStyles,
            'mt-2 inline-flex min-h-11 items-center text-sm underline decoration-current'
          )}
        >
          See {roundLabel(view.nextRound)} matches
        </Link>
      ) : null}
    </section>
  );
}
