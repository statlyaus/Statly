import type { ReactElement } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

import { ClubSquare } from '@/components/ui/ClubSquare';
import { EmptyState } from '@/components/ui/EmptyState';
import {
  badgeStyles,
  buttonStyles,
  focusInset,
  textLinkStyles,
} from '@/components/ui/controlStyles';
import type { TippingCompSummary, TippingRoundView } from '@/server/tipping/readModels';
import { cn } from '@/lib/utils';

import { formatBounce, roundLabel } from './tippingFormat';

export interface TippingHubProps {
  readonly round: TippingRoundView | null;
  readonly comps: readonly TippingCompSummary[];
  readonly displayName: string;
}

/**
 * Signed-in landing hub for Statly Tipping: round lock status, tip completion progress,
 * match preview and your private comps in one view.
 */
export function TippingHub({ round, comps, displayName }: TippingHubProps): ReactElement {
  const totalMatches = round?.matches.length ?? 0;
  const openMatches = round ? round.matches.filter((m) => !m.locked) : [];
  const untippedOpen = openMatches.filter((m) => !m.myTip).length;
  const allOpenTipped = openMatches.length > 0 && untippedOpen === 0;
  const bestRank = comps
    .map((comp) => comp.myRank)
    .filter((rank): rank is number => rank !== null)
    .sort((a, b) => a - b)[0];

  return (
    <div className="space-y-8">
      <header className="ground-white border border-border bg-card p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className={badgeStyles({ tone: 'accent', size: 'sm' })}>
                {round && totalMatches > 0
                  ? `${round.season} · ${roundLabel(round.round)}`
                  : 'AFL tipping'}
              </span>
              {allOpenTipped ? (
                <span className={badgeStyles({ tone: 'muted', size: 'sm' })}>Round tipped</span>
              ) : untippedOpen > 0 ? (
                <span className={badgeStyles({ tone: 'warning', size: 'sm' })}>
                  {untippedOpen} {untippedOpen === 1 ? 'tip' : 'tips'} to enter
                </span>
              ) : null}
              {round?.jokerRound === round?.round &&
              round?.jokerRound !== null &&
              round?.jokerRound !== undefined ? (
                <span className={badgeStyles({ tone: 'accent', size: 'sm' })}>2× Joker</span>
              ) : null}
            </div>
            <h1 className="font-display text-3xl font-black tracking-[-0.03em] text-foreground sm:text-4xl">
              {displayName ? `Tipping hub · ${displayName}` : 'Tipping hub'}
            </h1>
            <p className="max-w-[58ch] font-sans text-sm leading-relaxed text-muted-foreground sm:text-base">
              Enter one set of tips each round and track every private comp from one place. Each
              match locks at its own bounce.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Link href="/tipping/play" className={buttonStyles({ variant: 'primary', size: 'md' })}>
              {untippedOpen > 0 ? 'Enter my tips' : 'Open tip sheet'}
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
            <Link
              href="/tipping/gauntlet"
              className={buttonStyles({ variant: 'outline', size: 'md' })}
            >
              The Gauntlet
            </Link>
            <Link
              href="/tipping/comps"
              className={buttonStyles({ variant: 'outline', size: 'md' })}
            >
              {comps.length > 0 ? 'Manage comps' : 'Join or start a comp'}
            </Link>
          </div>
        </div>

        <dl className="mt-6 grid gap-4 border-t border-border pt-6 sm:grid-cols-3">
          <div className="border border-border bg-muted p-4">
            <dt className="font-display text-xs font-bold text-muted-foreground">
              This round&apos;s tips
            </dt>
            <dd className="mt-1 font-display text-2xl font-black tabular-nums text-foreground">
              {totalMatches > 0 ? `${round?.tipped ?? 0} of ${totalMatches}` : 'No fixture'}
            </dd>
            <p className="mt-1 font-sans text-xs text-muted-foreground">
              {round && round.correct > 0
                ? `${round.correct} correct so far`
                : untippedOpen > 0
                  ? `${untippedOpen} open ${untippedOpen === 1 ? 'match' : 'matches'} remaining`
                  : totalMatches > 0
                    ? 'Every open match has a pick'
                    : 'Waiting on AFL fixture release'}
            </p>
          </div>

          <div className="border border-border bg-muted p-4">
            <dt className="font-display text-xs font-bold text-muted-foreground">
              Next bounce lock
            </dt>
            <dd className="mt-1 font-display text-lg font-extrabold text-foreground">
              {round?.nextLockAt ? formatBounce(round.nextLockAt) : 'No open locks'}
            </dd>
            <p className="mt-1 font-sans text-xs text-muted-foreground">
              {round?.nextLockAt
                ? 'Times shown in Melbourne time'
                : totalMatches > 0
                  ? 'All matches in this round have started'
                  : 'Locks open automatically with the fixture'}
            </p>
          </div>

          <div className="border border-border bg-muted p-4">
            <dt className="font-display text-xs font-bold text-muted-foreground">Your comps</dt>
            <dd className="mt-1 font-display text-2xl font-black tabular-nums text-foreground">
              {comps.length} {comps.length === 1 ? 'comp' : 'comps'}
            </dd>
            <p className="mt-1 font-sans text-xs text-muted-foreground">
              {bestRank !== undefined
                ? `Best ladder rank: #${bestRank}`
                : comps.length > 0
                  ? 'Ladder opens after the first result'
                  : 'Create one or join with an 8-character code'}
            </p>
          </div>
        </dl>
      </header>

      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <section
          aria-labelledby="hub-round-heading"
          className="ground-white border border-border bg-card p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-4">
            <div>
              <h2
                id="hub-round-heading"
                className="font-display text-xl font-extrabold text-foreground"
              >
                {round && totalMatches > 0
                  ? `${roundLabel(round.round)} matches`
                  : 'Upcoming round'}
              </h2>
              <p className="mt-0.5 font-sans text-xs text-muted-foreground">
                Your picks apply to every comp you belong to.
              </p>
            </div>
            <Link href="/tipping/play" className={textLinkStyles}>
              Edit tips
            </Link>
          </div>

          {round && round.matches.length > 0 ? (
            <ul className="mt-2 divide-y divide-border">
              {round.matches.map((match) => (
                <li
                  key={match.matchUid}
                  className="flex flex-wrap items-center justify-between gap-3 py-3.5"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 font-display text-sm font-bold text-foreground">
                      <ClubSquare club={match.homeTeam} />
                      <span className="font-sans text-xs font-normal text-muted-foreground">v</span>
                      <ClubSquare club={match.awayTeam} />
                      {match.isMarginMatch ? (
                        <span className={badgeStyles({ tone: 'muted', size: 'sm' })}>Margin</span>
                      ) : null}
                    </div>
                    <p className="font-sans text-xs text-muted-foreground">
                      {formatBounce(match.startTimeUtc)}
                      {match.venue ? ` · ${match.venue}` : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    {match.myTip ? (
                      <span className={badgeStyles({ tone: 'accent', size: 'sm', caps: false })}>
                        Tip: {match.myTip.pickedClub}
                        {match.isMarginMatch && match.myTip.margin !== null
                          ? ` by ${match.myTip.margin}`
                          : ''}
                      </span>
                    ) : match.locked ? (
                      <span className={badgeStyles({ tone: 'muted', size: 'sm' })}>No tip</span>
                    ) : (
                      <span className={badgeStyles({ tone: 'warning', size: 'sm' })}>
                        Not tipped
                      </span>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <div className="pt-4">
              <EmptyState
                title="No fixture yet"
                headingLevel={3}
                message="The upcoming AFL fixture is not loaded yet. Matches will appear here as soon as the round is published."
              />
            </div>
          )}
        </section>

        <section
          aria-labelledby="hub-comps-heading"
          className="ground-white border border-border bg-card p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-4">
            <div>
              <h2
                id="hub-comps-heading"
                className="font-display text-xl font-extrabold text-foreground"
              >
                Your tipping comps
              </h2>
              <p className="mt-0.5 font-sans text-xs text-muted-foreground">
                Live ladders, margin tie-breaks and locked picks.
              </p>
            </div>
            <Link href="/tipping/comps" className={textLinkStyles}>
              All comps
            </Link>
          </div>

          {comps.length > 0 ? (
            <ul className="mt-2 divide-y divide-border">
              {comps.map((comp) => (
                <li key={comp.id}>
                  <Link
                    href={`/tipping/comps/${comp.id}`}
                    className={cn(
                      'flex min-h-11 items-center justify-between gap-3 py-3.5 transition hover:bg-muted',
                      focusInset
                    )}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate font-display text-base font-extrabold text-foreground">
                          {comp.name}
                        </span>
                        {comp.isOwner ? (
                          <span className={badgeStyles({ tone: 'muted', size: 'sm' })}>Owner</span>
                        ) : null}
                      </div>
                      <p className="mt-0.5 font-sans text-xs text-muted-foreground">
                        {comp.season} · {comp.memberCount}{' '}
                        {comp.memberCount === 1 ? 'tipster' : 'tipsters'}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="font-display text-base font-black tabular-nums text-foreground">
                        {comp.myRank !== null ? `#${comp.myRank}` : '—'}
                      </p>
                      <p className="font-sans text-xs tabular-nums text-muted-foreground">
                        {comp.myPoints} {comp.myPoints === 1 ? 'pt' : 'pts'}
                      </p>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <div className="mt-4 space-y-4 border border-border bg-muted p-4">
              <p className="font-display text-base font-extrabold text-foreground">
                No comps joined yet
              </p>
              <p className="font-sans text-sm leading-relaxed text-muted-foreground">
                Start a private comp for work, mates or family and share the 8-character code — or
                paste an invite link from your organiser.
              </p>
              <Link
                href="/tipping/comps"
                className={buttonStyles({ variant: 'primary', size: 'sm' })}
              >
                Create or join a comp
              </Link>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
