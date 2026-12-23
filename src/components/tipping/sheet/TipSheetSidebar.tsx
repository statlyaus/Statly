'use client';

import Link from 'next/link';
import type { ReactElement } from 'react';
import { ArrowRight, Flame, Shield, Sparkles } from 'lucide-react';

import {
  alertStyles,
  badgeStyles,
  buttonStyles,
  focusInset,
  noTilt,
  textLinkStyles,
} from '@/components/ui/controlStyles';
import { getTeamAbbreviation } from '@/lib/teamLogos';
import { cn } from '@/lib/utils';
import type { GauntletView } from '@/server/tipping/gauntlet';
import type { TippingCompSummary, TippingSeasonPulse } from '@/server/tipping/readModels';

import { formatCountdown, roundLabel } from '../tippingFormat';

interface TipSheetSidebarProps {
  readonly season: number;
  readonly round: number;
  readonly tippedCount: number;
  readonly totalMatches: number;
  readonly correctCount: number;
  readonly nextLockAt: string | null;
  readonly nowMs: number | null;
  readonly marginSummary: string | null;
  readonly seasonPulse?: TippingSeasonPulse;
  readonly comps?: readonly TippingCompSummary[];
  readonly gauntlet?: GauntletView | null;
  readonly jokerRound: number | null;
  readonly jokerLocked: boolean;
  readonly firstMatchLocked: boolean;
  readonly jokerBusy: boolean;
  readonly jokerError: string | null;
  readonly onToggleJoker: () => void;
}

export function TipSheetSidebar({
  season,
  round,
  tippedCount,
  totalMatches,
  correctCount,
  nextLockAt,
  nowMs,
  marginSummary,
  seasonPulse,
  comps,
  gauntlet,
  jokerRound,
  jokerLocked,
  firstMatchLocked,
  jokerBusy,
  jokerError,
  onToggleJoker,
}: TipSheetSidebarProps): ReactElement {
  const progressPct = totalMatches > 0 ? Math.round((tippedCount / totalMatches) * 100) : 0;
  const jokerActiveHere = jokerRound === round;
  const jokerUsedElsewhere = jokerRound !== null && jokerRound !== round;
  const jokerCounts =
    comps === undefined || comps.some((comp) => comp.season === season && comp.jokerEnabled);
  const canToggleJoker =
    !firstMatchLocked && (!jokerLocked || jokerActiveHere) && (jokerCounts || jokerActiveHere);

  return (
    <aside aria-label="Round summary and comps" className="space-y-5 lg:sticky lg:top-20">
      {/* Round Scorecard */}
      <section
        aria-labelledby="round-scorecard-heading"
        className="ground-white border border-border bg-card p-5"
      >
        <div className="flex items-center justify-between gap-2">
          <h2
            id="round-scorecard-heading"
            className="font-display text-base font-extrabold text-foreground"
          >
            {roundLabel(round)} summary
          </h2>
          {jokerActiveHere ? (
            <span className={badgeStyles({ tone: 'accent', size: 'sm' })}>2× Joker</span>
          ) : null}
        </div>

        <div className="mt-3 space-y-1.5">
          <div className="flex items-baseline justify-between font-sans text-xs">
            <span className="text-muted-foreground">Tips entered</span>
            <span className="font-display font-extrabold tabular-nums text-foreground">
              {tippedCount} of {totalMatches}
            </span>
          </div>
          <div className="h-2.5 w-full border border-foreground bg-muted" aria-hidden="true">
            <div
              className="h-full bg-warning transition-all"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        <dl className="mt-4 divide-y divide-border font-sans text-sm">
          {marginSummary ? (
            <div className="flex items-center justify-between gap-2 py-2">
              <dt className="text-muted-foreground">Margin tip</dt>
              <dd className="font-display font-bold tabular-nums text-foreground">
                {marginSummary}
              </dd>
            </div>
          ) : null}
          <div className="flex items-center justify-between gap-2 py-2">
            <dt className="text-muted-foreground">Next lock</dt>
            <dd className="font-display font-bold tabular-nums text-foreground">
              {nextLockAt && nowMs !== null
                ? formatCountdown(nextLockAt, nowMs)
                : nextLockAt
                  ? 'Open'
                  : 'All locked'}
            </dd>
          </div>
          {correctCount > 0 ? (
            <div className="flex items-center justify-between gap-2 py-2">
              <dt className="text-muted-foreground">Correct this round</dt>
              <dd className="font-display font-bold tabular-nums text-foreground">
                {correctCount}
              </dd>
            </div>
          ) : null}
          {seasonPulse && seasonPulse.totalPoints > 0 ? (
            <>
              <div className="flex items-center justify-between gap-2 py-2">
                <dt className="text-muted-foreground">{season} tip points</dt>
                <dd className="font-display font-bold tabular-nums text-foreground">
                  {seasonPulse.totalPoints}
                </dd>
              </div>
              {seasonPulse.currentStreak >= 2 ? (
                <div className="flex items-center justify-between gap-2 py-2">
                  <dt className="inline-flex items-center gap-1 text-muted-foreground">
                    <Flame className="size-3.5 text-warning-text" aria-hidden="true" />
                    <span>Streak</span>
                  </dt>
                  <dd className="font-display font-bold tabular-nums text-foreground">
                    {seasonPulse.currentStreak} in a row
                  </dd>
                </div>
              ) : null}
            </>
          ) : null}
        </dl>
      </section>

      {/* Once-per-season Joker Round */}
      <section
        aria-labelledby="joker-round-heading"
        className={cn(
          'ground-white border border-border bg-card p-5',
          jokerActiveHere && 'border-l-[6px] border-l-warning'
        )}
      >
        <div className="flex items-center justify-between gap-2">
          <h2
            id="joker-round-heading"
            className="inline-flex items-center gap-1.5 font-display text-base font-extrabold text-foreground"
          >
            <Sparkles className="size-4" aria-hidden="true" />
            <span>Joker round</span>
          </h2>
          <span className={badgeStyles({ tone: jokerActiveHere ? 'accent' : 'muted', size: 'xs' })}>
            {jokerActiveHere
              ? 'Active (2×)'
              : jokerLocked && jokerRound !== null
                ? `Used R${jokerRound}`
                : '1 per season'}
          </span>
        </div>

        <p className="mt-2 font-sans text-xs leading-relaxed text-muted-foreground">
          {!jokerCounts
            ? `A Joker doubles one round, but only in comps that turn Joker rounds on. None of your ${season} comps do${jokerActiveHere ? `, so yours on ${roundLabel(round)} changes nothing` : ''}.`
            : jokerActiveHere
              ? `Your season Joker is set on ${roundLabel(round)} and doubles your points in comps with Joker rounds turned on.`
              : jokerUsedElsewhere && jokerLocked
                ? `Your ${season} Joker was locked in on ${roundLabel(jokerRound!)}.`
                : jokerUsedElsewhere
                  ? `Currently queued on ${roundLabel(jokerRound!)}. You can move it here before either round bounces.`
                  : 'Play your once-per-season Joker before the first bounce to double this round in your comps with Joker rounds on.'}
        </p>

        {jokerError ? (
          <p
            role="alert"
            className={cn(alertStyles({ tone: 'error' }), 'mt-3 p-2.5 font-sans text-xs')}
          >
            {jokerError}
          </p>
        ) : null}

        {canToggleJoker && !jokerLocked ? (
          <div className="mt-3">
            <button
              type="button"
              disabled={jokerBusy}
              onClick={onToggleJoker}
              className={cn(
                buttonStyles({ variant: jokerActiveHere ? 'outline' : 'primary', size: 'sm' }),
                noTilt,
                'w-full'
              )}
            >
              {jokerBusy
                ? 'Updating Joker…'
                : jokerActiveHere
                  ? `Cancel Joker on ${roundLabel(round)}`
                  : jokerUsedElsewhere
                    ? `Move Joker to ${roundLabel(round)}`
                    : `Play Joker on ${roundLabel(round)}`}
            </button>
          </div>
        ) : null}
      </section>

      {/* The Gauntlet survival card */}
      {gauntlet ? (
        <section
          aria-labelledby="gauntlet-rail-heading"
          className="ground-white border border-border bg-card p-5"
        >
          <div className="flex items-center justify-between gap-2">
            <h2
              id="gauntlet-rail-heading"
              className="inline-flex items-center gap-1.5 font-display text-base font-extrabold text-foreground"
            >
              <Shield className="size-4" aria-hidden="true" />
              <span>The Gauntlet</span>
            </h2>
            <span
              className={badgeStyles({
                tone: gauntlet.alive ? 'accent' : 'muted',
                size: 'xs',
              })}
            >
              {gauntlet.alive ? 'Alive' : 'Eliminated'}
            </span>
          </div>

          <p className="mt-2 font-sans text-xs leading-relaxed text-muted-foreground">
            {gauntlet.alive
              ? gauntlet.currentPick
                ? `${roundLabel(gauntlet.round)} pick: ${getTeamAbbreviation(gauntlet.currentPick.pickedClub)} (${gauntlet.currentPick.pickedClub}). ${gauntlet.roundsSurvived} survived.`
                : `Pick one club to win ${roundLabel(gauntlet.round)} — no club can be used twice.`
              : (gauntlet.eliminatedReason ?? 'Eliminated from this season’s Gauntlet.')}
          </p>

          <div className="mt-3">
            <Link
              href={`/tipping/gauntlet?season=${season}&round=${round}`}
              className={cn(buttonStyles({ variant: 'outline', size: 'sm' }), noTilt, 'w-full')}
            >
              <span>{gauntlet.currentPick ? 'Open Gauntlet' : 'Pick Gauntlet club'}</span>
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </div>
        </section>
      ) : null}

      {/* Your Private Comps */}
      {comps !== undefined ? (
        <section
          aria-labelledby="rail-comps-heading"
          className="ground-white border border-border bg-card p-5"
        >
          <div className="flex items-center justify-between gap-2">
            <h2
              id="rail-comps-heading"
              className="font-display text-base font-extrabold text-foreground"
            >
              Your comps
            </h2>
            <Link href="/tipping/comps" className={cn(textLinkStyles, 'text-xs')}>
              Manage
            </Link>
          </div>
          {comps.length === 0 ? (
            <p className="mt-2 font-sans text-xs text-muted-foreground">
              Your tips count in every comp you join.{' '}
              <Link href="/tipping/comps" className={textLinkStyles}>
                Create or join a comp
              </Link>
            </p>
          ) : (
            <ul className="mt-2 divide-y divide-border">
              {comps.map((comp) => (
                <li key={comp.id}>
                  <Link
                    href={`/tipping/comps/${comp.id}`}
                    className={cn(
                      'flex min-h-11 items-center justify-between gap-2 py-2.5 transition hover:bg-muted',
                      focusInset
                    )}
                  >
                    <span className="min-w-0 truncate font-display text-sm font-bold text-foreground">
                      {comp.name}
                    </span>
                    <span className="shrink-0 font-sans text-xs tabular-nums text-muted-foreground">
                      {comp.myRank !== null ? `#${comp.myRank}` : '–'} · {comp.myPoints} pts
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}
    </aside>
  );
}
