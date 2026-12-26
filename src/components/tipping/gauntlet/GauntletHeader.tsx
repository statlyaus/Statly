import Link from 'next/link';
import type { ReactElement } from 'react';

import { ordinal } from '@/components/league/standings/raceFormat';
import { badgeStyles, buttonStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

import { formatDeadlineFigure, formatLongDay, roundLabel } from '../tippingFormat';
import {
  aheadRound,
  canPickNow,
  count,
  countOf,
  decidingText,
  nextGauntletText,
  outText,
  sentenceCase,
  type PlayableGauntlet,
} from './gauntletCopy';
import { card, eyebrow, smallText } from './gauntletStyles';

interface Fact {
  readonly name: string;
  readonly value: string;
  readonly note?: string;
}

function Facts({ facts }: { readonly facts: readonly Fact[] }): ReactElement {
  return (
    <dl className="flex divide-x divide-border border-t border-border pt-4 md:border-t-0 md:pt-0">
      {facts.map((fact) => (
        <div key={fact.name} className="px-4 first:pl-0 last:pr-0 md:px-8">
          <dt className="font-display text-xs font-bold text-muted-foreground">{fact.name}</dt>
          <dd className="mt-1">
            <span className="font-display text-[1.75rem] font-black leading-none tracking-[-0.03em] text-foreground">
              {fact.value}
            </span>
            {fact.note ? (
              <span className="mt-1 block font-sans text-xs text-muted-foreground">
                {fact.note}
              </span>
            ) : null}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function inStatus(view: PlayableGauntlet): string {
  const { pick } = view;
  const round = roundLabel(view.round);
  if (canPickNow(view)) {
    const survived =
      view.roundsSurvived > 0
        ? `You have survived ${countOf(view.roundsSurvived, 'round', 'rounds')}. `
        : '';
    if (pick?.outcome === 'moved') return `${survived}Your ${round} match moved to another round.`;
    return `${survived}${pick ? `Your ${round} pick is in.` : `You have not picked for ${round}.`}`;
  }
  const gone = view.outThisRoundTotal;
  const players = !view.roundUnderWay
    ? ''
    : gone === 0
      ? `No players have gone out in ${round} yet. `
      : `${sentenceCase(countOf(gone, 'player has', 'players have'))} gone out in ${round} so far. `;
  switch (pick?.outcome) {
    case 'pending':
      return `${players}${view.pick?.resultLate ? 'Your match has no result yet.' : 'Your match is on now.'}`;
    case 'won':
      return `${players}Your club won, so you stay in.`;
    case 'drew':
      return `${players}Your match was a draw, so you stay in.`;
    case 'void':
      return `${players}Your match was abandoned, so you stay in.`;
    case 'moved':
      return `${players}Your match moved to another round, so you stay in.`;
    default:
      return `${players}You have no club to pick in ${round}, so you stay in.`;
  }
}

function headerParts(view: PlayableGauntlet): {
  badge: string;
  status: string;
  detail?: string;
  facts: Fact[];
} {
  const stillIn: Fact = {
    name: 'Still in',
    value: count(view.stillIn),
    note: `of ${count(view.entrants)}`,
  };
  const beforeStart: Fact[] = [
    { name: 'Players in so far', value: count(view.entrants) },
    { name: 'Entries close', ...formatDeadlineFigure(view.entriesClose) },
  ];
  const margin: Fact = {
    name: 'Your margin',
    value: count(view.margin),
    note: view.rank === null ? undefined : `${ordinal(view.rank)} of ${count(view.stillIn)}`,
  };

  if (view.phase === 'entry') {
    return {
      badge: 'Entries open',
      status:
        'Everyone on Statly Tipping plays in one Gauntlet. Pick a club to win each round, and be the last player in.',
      facts: beforeStart,
    };
  }
  if (view.phase === 'deciding') {
    return {
      badge: 'Finished',
      status: decidingText(roundLabel(view.round)),
      detail: view.out ? outText(view.out) : undefined,
      facts: [],
    };
  }
  if (view.phase === 'closed') {
    const waiting = !view.roundUnderWay && aheadRound(view) === null;
    const nextStart = waiting ? view.matches[0]?.startTimeUtc : undefined;
    return {
      badge: 'Entries closed',
      status: `Entries closed when ${roundLabel(view.firstRound)} started on ${formatLongDay(view.entriesClose)}. ${nextGauntletText(view)}`,
      facts:
        view.entrants === 0
          ? []
          : nextStart
            ? [stillIn, { name: 'Next round', ...formatDeadlineFigure(nextStart) }]
            : [stillIn],
    };
  }
  if (view.phase === 'out') {
    return {
      badge: 'Out',
      status: view.out ? outText(view.out) : 'You are out of this Gauntlet.',
      detail: `You can follow the rest of this Gauntlet here. ${nextGauntletText(view, 'The next one')}`,
      facts: [
        { name: 'Rounds survived', value: count(view.roundsSurvived) },
        { ...margin, note: undefined },
        stillIn,
      ],
    };
  }
  const mustPick = canPickNow(view) && view.pick?.outcome !== 'open' && view.pickBy !== null;
  return {
    badge: 'You are in',
    status: inStatus(view),
    facts:
      mustPick && view.pickBy !== null
        ? [{ name: 'Pick by', ...formatDeadlineFigure(view.pickBy) }, stillIn]
        : view.shownRound === null
          ? beforeStart
          : [
              stillIn,
              margin,
              {
                name: 'Clubs left',
                value: count(view.clubsLeft),
                note: `of ${count(view.clubsTotal)}`,
              },
            ],
  };
}

export function GauntletHeader({ view }: { readonly view: PlayableGauntlet }): ReactElement {
  const { badge, status, detail, facts } = headerParts(view);
  return (
    <header className={cn(card, 'grid gap-6 md:grid-cols-[minmax(0,1fr)_auto] md:items-end')}>
      <div>
        <div className="flex items-center gap-3">
          <span className={badgeStyles({ tone: view.phase === 'out' ? 'loss' : 'muted' })}>
            {badge}
          </span>
          <span className={eyebrow}>
            {view.season} · {roundLabel(view.round)}
          </span>
        </div>
        <h1 className="heading-page mt-3 text-foreground">The Gauntlet</h1>
        <p className="mt-2 max-w-[58ch] font-sans text-base leading-relaxed text-foreground">
          {status}
        </p>
        {detail ? <p className={cn(smallText, 'mt-1 max-w-[58ch]')}>{detail}</p> : null}
        {view.phase === 'closed' ? (
          <Link
            href={`/tipping/play?season=${view.season}`}
            className={cn(buttonStyles({ variant: 'primary' }), 'mt-4')}
          >
            Enter my tips
          </Link>
        ) : null}
      </div>
      {facts.length > 0 ? <Facts facts={facts} /> : null}
    </header>
  );
}
