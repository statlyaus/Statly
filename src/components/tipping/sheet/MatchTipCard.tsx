'use client';

import type { ReactElement } from 'react';
import { Check, Lock, Minus, Plus } from 'lucide-react';

import { ClubSquare } from '@/components/ui/ClubSquare';
import {
  badgeStyles,
  buttonStyles,
  chipStyles,
  fieldLabelStyles,
  fieldStyles,
  noTilt,
  resultTone,
} from '@/components/ui/controlStyles';
import { WholeNumberField } from '@/components/ui/WholeNumberField';
import { getTeamAbbreviation } from '@/lib/teamLogos';
import { cn } from '@/lib/utils';
import type { TeamFormPip, TeamLadderStanding } from '@/server/tipping/matchIntel';
import type { TippingRoundMatch } from '@/server/tipping/readModels';
import type { TipOutcome } from '@/server/tipping/scoring';

import {
  formatCountdown,
  formatLadderRecord,
  formatMatchTime,
  isLockImminent,
  percent,
} from '../tippingFormat';
import { TeamFormPips } from './TeamFormPips';

const MARGIN_PRESETS = [6, 12, 18, 24, 36] as const;

const OUTCOME_BADGE: Partial<Record<TipOutcome, { tone: 'accent' | 'muted'; label: string }>> = {
  correct: { tone: 'accent', label: 'Correct' },
  wrong: { tone: 'muted', label: 'Wrong' },
  draw: { tone: 'muted', label: 'Draw' },
  void: { tone: 'muted', label: 'Void' },
  missed: { tone: 'muted', label: 'No tip' },
  pending: { tone: 'muted', label: 'Awaiting result' },
};

interface MatchTipCardProps {
  readonly match: TippingRoundMatch;
  readonly pickedClub: string | null;
  readonly margin: number | null;
  readonly season: number;
  readonly nowMs: number | null;
  readonly onPickClub: (club: string) => void;
  readonly onMarginChange: (margin: number | null) => void;
  readonly onMarginErrorChange: (error: string | null) => void;
}

function LadderMeta({
  standing,
  season,
}: {
  readonly standing: TeamLadderStanding | null;
  readonly season: number;
}): ReactElement | null {
  if (!standing) return null;
  const prefix = standing.ladderSeason < season ? `${standing.ladderSeason} ` : '';
  return (
    <span className="font-sans text-xs tabular-nums text-muted-foreground">
      {prefix}#{standing.rank} · {formatLadderRecord(standing)}
    </span>
  );
}

function TeamPickerTile({
  club,
  side,
  picked,
  otherPicked,
  standing,
  form,
  season,
  onSelect,
}: {
  readonly club: string;
  readonly side: 'Home' | 'Away';
  readonly picked: boolean;
  readonly otherPicked: boolean;
  readonly standing: TeamLadderStanding | null;
  readonly form: readonly TeamFormPip[];
  readonly season: number;
  readonly onSelect: () => void;
}): ReactElement {
  return (
    <button
      type="button"
      aria-pressed={picked}
      onClick={onSelect}
      className={cn(
        chipStyles({ picked }),
        noTilt,
        'flex h-auto min-h-[4.75rem] w-full flex-col items-stretch justify-between gap-2 px-4 py-3 text-left',
        picked && 'shadow-hard',
        !picked && otherPicked && 'border-border bg-muted text-foreground hover:border-foreground'
      )}
    >
      <span className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-2.5">
          <ClubSquare club={club} />
          <span className="truncate font-display text-base font-extrabold">{club}</span>
        </span>
        <span className="flex shrink-0 items-center gap-1.5">
          <span
            className={cn(
              'font-display text-[0.6875rem] font-bold uppercase tracking-[0.08em]',
              picked ? 'text-warning-foreground' : 'text-muted-foreground'
            )}
          >
            {side}
          </span>
          {picked ? (
            <span
              aria-hidden="true"
              className="inline-flex size-5 items-center justify-center bg-foreground text-background"
            >
              <Check className="size-3.5" strokeWidth={3} />
            </span>
          ) : null}
        </span>
      </span>

      {standing || form.length > 0 ? (
        <span className="flex flex-wrap items-center justify-between gap-2">
          <LadderMeta standing={standing} season={season} />
          <TeamFormPips form={form} club={club} />
        </span>
      ) : null}
    </button>
  );
}

export function MatchTipCard({
  match,
  pickedClub,
  margin,
  season,
  nowMs,
  onPickClub,
  onMarginChange,
  onMarginErrorChange,
}: MatchTipCardProps): ReactElement {
  const intel = match.intel ?? null;
  const badge = match.locked ? OUTCOME_BADGE[match.outcome] : undefined;
  const countdown =
    !match.locked && nowMs !== null ? formatCountdown(match.startTimeUtc, nowMs) : null;
  const imminent = !match.locked && nowMs !== null && isLockImminent(match.startTimeUtc, nowMs);
  const homePicked = pickedClub === match.homeTeam;
  const awayPicked = pickedClub === match.awayTeam;
  const marginMissingWarning =
    match.isMarginMatch && !match.locked && pickedClub !== null && margin === null;

  const stepMargin = (delta: number) => {
    const base = margin ?? 12;
    const next = Math.max(0, Math.min(300, base + delta));
    onMarginChange(next);
    onMarginErrorChange(null);
  };

  return (
    <li
      className={cn(
        'ground-white border border-border bg-card',
        match.isMarginMatch && 'border-l-[6px] border-l-warning'
      )}
    >
      <div className="space-y-4 p-4 sm:p-5">
        {/* Card metadata header */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-display text-xs font-extrabold text-foreground">
              {formatMatchTime(match.startTimeUtc)}
            </span>
            {match.venue ? (
              <>
                <span aria-hidden="true" className="text-muted-foreground">
                  ·
                </span>
                <span className="font-sans text-xs text-muted-foreground">{match.venue}</span>
              </>
            ) : null}
            {match.isMarginMatch ? (
              <span className={badgeStyles({ tone: 'accent', size: 'xs' })}>Margin match</span>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {match.locked ? (
              <>
                <span className="inline-flex items-center gap-1 font-sans text-xs text-muted-foreground">
                  <Lock className="size-3.5" aria-hidden="true" />
                  <span>Locked</span>
                </span>
                {badge ? (
                  <span className={badgeStyles({ tone: badge.tone, size: 'sm', caps: false })}>
                    {badge.label}
                  </span>
                ) : null}
              </>
            ) : countdown ? (
              <span
                className={cn(
                  'font-sans text-xs tabular-nums',
                  imminent ? 'font-semibold text-warning-text' : 'text-muted-foreground'
                )}
              >
                {countdown}
              </span>
            ) : null}
          </div>
        </div>

        {/* Locked / Final scoreboard view vs Open head-to-head picker */}
        {match.locked ? (
          <div className="space-y-3">
            <div className="grid grid-cols-1 items-center gap-3 border border-border bg-muted p-3.5 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
              <div
                className={cn(
                  'flex items-center justify-between gap-2',
                  match.myTip?.pickedClub === match.homeTeam && 'font-bold'
                )}
              >
                <div className="flex min-w-0 items-center gap-2">
                  <ClubSquare club={match.homeTeam} />
                  <span className="truncate font-display text-base font-extrabold text-foreground">
                    {match.homeTeam}
                  </span>
                  {match.winner === match.homeTeam ? (
                    <span
                      className={cn(
                        'inline-flex h-5 min-w-5 items-center justify-center px-1 font-display text-[0.6875rem] font-extrabold leading-none',
                        resultTone.win
                      )}
                    >
                      W
                    </span>
                  ) : null}
                </div>
                {match.homePoints !== null ? (
                  <span className="font-display text-xl font-black tabular-nums text-foreground">
                    {match.homePoints}
                  </span>
                ) : null}
              </div>

              <span className="hidden font-display text-xs font-bold uppercase text-muted-foreground sm:inline">
                v
              </span>

              <div
                className={cn(
                  'flex items-center justify-between gap-2 sm:flex-row-reverse',
                  match.myTip?.pickedClub === match.awayTeam && 'font-bold'
                )}
              >
                <div className="flex min-w-0 items-center gap-2 sm:flex-row-reverse">
                  <ClubSquare club={match.awayTeam} />
                  <span className="truncate font-display text-base font-extrabold text-foreground">
                    {match.awayTeam}
                  </span>
                  {match.winner === match.awayTeam ? (
                    <span
                      className={cn(
                        'inline-flex h-5 min-w-5 items-center justify-center px-1 font-display text-[0.6875rem] font-extrabold leading-none',
                        resultTone.win
                      )}
                    >
                      W
                    </span>
                  ) : null}
                </div>
                {match.awayPoints !== null ? (
                  <span className="font-display text-xl font-black tabular-nums text-foreground">
                    {match.awayPoints}
                  </span>
                ) : null}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 font-sans text-sm">
              <span className="text-foreground">
                {match.myTip ? (
                  <>
                    Your tip:{' '}
                    <strong className="font-display font-extrabold">
                      {match.myTip.pickedClub}
                    </strong>
                    {match.isMarginMatch && match.myTip.margin !== null
                      ? ` by ${match.myTip.margin}`
                      : ''}
                  </>
                ) : (
                  <span className="text-muted-foreground">You did not tip this match.</span>
                )}
              </span>

              {match.split && match.split.total > 0 ? (
                <div className="flex min-w-52 flex-1 flex-col gap-1 sm:max-w-72">
                  <div className="flex h-2.5 border border-foreground" aria-hidden="true">
                    <span
                      className="bg-warning"
                      style={{ width: `${percent(match.split.home, match.split.total)}%` }}
                    />
                    <span className="flex-1 bg-foreground" />
                  </div>
                  <p className="flex justify-between font-sans text-xs tabular-nums text-muted-foreground">
                    <span>
                      {percent(match.split.home, match.split.total)}%{' '}
                      {getTeamAbbreviation(match.homeTeam)}
                    </span>
                    <span>
                      {percent(match.split.away, match.split.total)}%{' '}
                      {getTeamAbbreviation(match.awayTeam)}
                    </span>
                  </p>
                </div>
              ) : null}
            </div>
          </div>
        ) : (
          <fieldset className="space-y-3">
            <legend className="sr-only">
              Tip the winner of {match.homeTeam} v {match.awayTeam}
            </legend>
            <div className="grid grid-cols-1 items-stretch gap-3 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
              <TeamPickerTile
                club={match.homeTeam}
                side="Home"
                picked={homePicked}
                otherPicked={awayPicked}
                standing={intel?.homeLadder ?? null}
                form={intel?.homeForm ?? []}
                season={season}
                onSelect={() => onPickClub(match.homeTeam)}
              />

              <div className="hidden items-center justify-center sm:flex" aria-hidden="true">
                <span className="inline-flex size-7 items-center justify-center border border-border bg-muted font-display text-xs font-extrabold text-muted-foreground">
                  v
                </span>
              </div>

              <TeamPickerTile
                club={match.awayTeam}
                side="Away"
                picked={awayPicked}
                otherPicked={homePicked}
                standing={intel?.awayLadder ?? null}
                form={intel?.awayForm ?? []}
                season={season}
                onSelect={() => onPickClub(match.awayTeam)}
              />
            </div>
          </fieldset>
        )}

        {/* Objective match intel footer (H2H & Venue record) */}
        {intel && (intel.h2h || intel.homeVenueRecord) ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border pt-2.5 font-sans text-xs text-muted-foreground">
            {intel.h2h ? (
              <span>
                <strong className="font-semibold text-foreground">
                  Last {intel.h2h.total} H2H:
                </strong>{' '}
                {getTeamAbbreviation(match.homeTeam)} {intel.h2h.homeWins}–{intel.h2h.awayWins}
                {intel.h2h.draws > 0 ? `–${intel.h2h.draws}` : ''}{' '}
                {getTeamAbbreviation(match.awayTeam)}
                {intel.h2h.lastMeeting
                  ? ` · Last: ${
                      intel.h2h.lastMeeting.winner
                        ? `${getTeamAbbreviation(intel.h2h.lastMeeting.winner)} by ${intel.h2h.lastMeeting.margin}`
                        : 'Draw'
                    }`
                  : ''}
              </span>
            ) : null}
            {intel.homeVenueRecord ? (
              <span>
                <strong className="font-semibold text-foreground">
                  At {intel.homeVenueRecord.venue}:
                </strong>{' '}
                {getTeamAbbreviation(match.homeTeam)} {intel.homeVenueRecord.wins}–
                {intel.homeVenueRecord.losses}
                {intel.homeVenueRecord.draws > 0 ? `–${intel.homeVenueRecord.draws}` : ''}
              </span>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* Integrated Margin Match Bar */}
      {match.isMarginMatch && !match.locked ? (
        <div className="border-t border-border bg-muted px-4 py-3.5 sm:px-5">
          <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
            <div className="space-y-1">
              <p className="font-display text-sm font-extrabold text-foreground">
                Winning margin tie-breaker
              </p>
              <p className="font-sans text-xs text-muted-foreground">
                {pickedClub
                  ? `Predict how many points ${pickedClub} will win by. Closer margin breaks ties on points.`
                  : 'Pick the winner above, then enter the margin for this opening match.'}
              </p>
              {marginMissingWarning ? (
                <p className="font-sans text-xs font-semibold text-warning-text">
                  Enter a margin so you do not default to 0.
                </p>
              ) : null}
            </div>

            <div className="flex flex-col gap-2 md:items-end">
              <div className="flex items-start gap-2">
                <button
                  type="button"
                  onClick={() => stepMargin(-1)}
                  aria-label="Decrease winning margin by 1"
                  className={cn(buttonStyles({ variant: 'outline', size: 'sm' }), 'h-11 w-11 px-0')}
                >
                  <Minus className="size-4" aria-hidden="true" />
                </button>
                <WholeNumberField
                  id={`margin-${match.matchUid}`}
                  label="Winning margin"
                  optional
                  min={0}
                  max={300}
                  value={margin}
                  onValueChange={onMarginChange}
                  onErrorChange={(_, error) => onMarginErrorChange(error)}
                  className="flex flex-col gap-1"
                  labelClassName={cn(fieldLabelStyles, 'sr-only')}
                  inputClassName={cn(
                    fieldStyles(),
                    'w-24 text-center font-display font-extrabold tabular-nums'
                  )}
                />
                <button
                  type="button"
                  onClick={() => stepMargin(1)}
                  aria-label="Increase winning margin by 1"
                  className={cn(buttonStyles({ variant: 'outline', size: 'sm' }), 'h-11 w-11 px-0')}
                >
                  <Plus className="size-4" aria-hidden="true" />
                </button>
              </div>

              <div
                className="flex flex-wrap items-center gap-1.5"
                role="group"
                aria-label="Quick margin presets"
              >
                {MARGIN_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    aria-pressed={margin === preset}
                    onClick={() => {
                      onMarginChange(preset);
                      onMarginErrorChange(null);
                    }}
                    className={buttonStyles({
                      variant: margin === preset ? 'primary' : 'outline',
                      size: 'xs',
                    })}
                  >
                    {preset} pts
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </li>
  );
}
