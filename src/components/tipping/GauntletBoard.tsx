'use client';

import Link from 'next/link';
import { useState, type ReactElement } from 'react';
import { Check, Lock, Shield, ShieldAlert } from 'lucide-react';

import { ClubSquare } from '@/components/ui/ClubSquare';
import {
  alertStyles,
  badgeStyles,
  buttonStyles,
  chipStyles,
  noTilt,
} from '@/components/ui/controlStyles';
import { EmptyState } from '@/components/ui/EmptyState';
import { authenticatedFetch } from '@/lib/authenticatedFetch';
import { cn } from '@/lib/utils';
import type { GauntletMatchOption, GauntletView } from '@/server/tipping/gauntlet';
import type { TeamFormPip, TeamLadderStanding } from '@/server/tipping/matchIntel';

import { RoundStrip } from './sheet/RoundStrip';
import { TeamFormPips } from './sheet/TeamFormPips';
import {
  formatLadderRecord,
  formatMatchDayHeading,
  formatMatchDayKey,
  formatMatchTime,
  roundLabel,
  shortRoundLabel,
} from './tippingFormat';

const HISTORY_BADGE = {
  survived: { tone: 'accent' as const, label: 'Survived' },
  eliminated: { tone: 'danger' as const, label: 'Eliminated' },
  open: { tone: 'accent' as const, label: 'Locked in' },
  pending: { tone: 'muted' as const, label: 'In play' },
  void: { tone: 'muted' as const, label: 'Void' },
  missed: { tone: 'danger' as const, label: 'Missed' },
} as const;

function GauntletClubButton({
  club,
  side,
  season,
  picked,
  usedInRound,
  matchLocked,
  pickLocked,
  alive,
  busy,
  standing,
  form,
  onSelect,
}: {
  readonly club: string;
  readonly side: 'Home' | 'Away';
  readonly season: number;
  readonly picked: boolean;
  readonly usedInRound: number | null;
  readonly matchLocked: boolean;
  readonly pickLocked: boolean;
  readonly alive: boolean;
  readonly busy: boolean;
  readonly standing: TeamLadderStanding | null;
  readonly form: readonly TeamFormPip[];
  readonly onSelect: () => void;
}): ReactElement {
  const unavailable = !alive || usedInRound !== null || matchLocked || pickLocked;
  const disabled = unavailable || busy;
  const ladderPrefix =
    standing && standing.ladderSeason < season ? `${standing.ladderSeason} ` : '';

  return (
    <button
      type="button"
      aria-pressed={picked}
      disabled={disabled}
      onClick={onSelect}
      className={cn(
        chipStyles({ picked }),
        noTilt,
        'flex h-auto min-h-[4.75rem] w-full flex-col items-stretch justify-between gap-2 px-4 py-3 text-left',
        picked && 'shadow-hard',
        unavailable &&
          !picked &&
          'cursor-not-allowed border-dashed border-border bg-muted text-muted-foreground'
      )}
    >
      <span className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-2.5">
          <ClubSquare club={club} />
          <span
            className={cn(
              'truncate font-display text-base font-extrabold',
              usedInRound !== null && 'line-through'
            )}
          >
            {club}
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-1.5">
          {usedInRound !== null ? (
            <span className={badgeStyles({ tone: 'muted', size: 'xs' })}>
              Used {shortRoundLabel(usedInRound)}
            </span>
          ) : matchLocked ? (
            <span className="inline-flex items-center gap-1 font-sans text-xs text-muted-foreground">
              <Lock className="size-3" aria-hidden="true" />
              <span>Locked</span>
            </span>
          ) : (
            <span
              className={cn(
                'font-display text-[0.6875rem] font-bold uppercase tracking-[0.08em]',
                picked ? 'text-warning-foreground' : 'text-muted-foreground'
              )}
            >
              {side}
            </span>
          )}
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
          {standing ? (
            <span className="font-sans text-xs tabular-nums text-muted-foreground">
              {ladderPrefix}#{standing.rank} · {formatLadderRecord(standing)}
            </span>
          ) : (
            <span />
          )}
          <TeamFormPips form={form} club={club} />
        </span>
      ) : null}
    </button>
  );
}

export function GauntletBoard({
  initialView,
}: {
  readonly initialView: GauntletView;
}): ReactElement {
  const [view, setView] = useState(initialView);
  const [savingClub, setSavingClub] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  if (view.matches.length === 0) {
    return (
      <EmptyState
        title="No Gauntlet fixture yet"
        headingLevel={2}
        message={`The ${view.season} AFL fixture is not loaded yet. The Gauntlet opens as soon as Round 1 matches appear.`}
      />
    );
  }

  const groupedMatches: { key: string; heading: string; matches: GauntletMatchOption[] }[] = [];
  for (const match of view.matches) {
    const key = formatMatchDayKey(match.startTimeUtc);
    const last = groupedMatches[groupedMatches.length - 1];
    if (last && last.key === key) last.matches.push(match);
    else {
      groupedMatches.push({
        key,
        heading: formatMatchDayHeading(match.startTimeUtc),
        matches: [match],
      });
    }
  }

  async function selectClub(matchUid: string, pickedClub: string) {
    setSavingClub(pickedClub);
    setMessage(null);
    try {
      const response = await authenticatedFetch('/api/tipping/gauntlet', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          season: view.season,
          round: view.round,
          matchUid,
          pickedClub,
        }),
      });
      const body = (await response.json().catch(() => null)) as
        | { success: true; data: { gauntlet: GauntletView | null } }
        | { success: false; error?: string }
        | null;
      if (!response.ok || !body?.success) {
        setMessage({
          tone: 'error',
          text:
            body && !body.success && body.error
              ? body.error
              : 'Gauntlet pick not saved. Check your connection and try again.',
        });
        return;
      }
      if (body.data.gauntlet) {
        setView(body.data.gauntlet);
      }
      setMessage({
        tone: 'success',
        text: `Gauntlet pick set to ${pickedClub} for ${roundLabel(view.round)}.`,
      });
    } catch {
      setMessage({
        tone: 'error',
        text: 'Gauntlet pick not saved. Check your connection and try again.',
      });
    } finally {
      setSavingClub(null);
    }
  }

  const usedCount = Object.keys(view.usedClubs).length;
  const pickLocked = Boolean(view.currentPick?.locked);

  return (
    <div className="space-y-6">
      <header className="ground-white border border-border bg-card p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className={badgeStyles({ tone: view.alive ? 'accent' : 'danger', size: 'sm' })}>
                {view.alive ? 'Alive' : 'Eliminated'}
              </span>
              <span className="font-display text-[0.6875rem] font-bold uppercase tracking-[0.1em] text-muted-foreground">
                {view.season} · {roundLabel(view.round)}
              </span>
            </div>
            <h1 className="font-display text-3xl font-black tracking-[-0.03em] text-foreground sm:text-4xl">
              The Gauntlet
            </h1>
            <p className="max-w-[58ch] font-sans text-sm leading-relaxed text-muted-foreground">
              Pick one AFL club to win each round. You cannot reuse a club all season — win or draw
              to survive, lose or miss a round and you are out.
            </p>
          </div>

          <Link
            href={`/tipping/play?season=${view.season}&round=${view.round}`}
            className={buttonStyles({ variant: 'outline', size: 'sm' })}
          >
            Back to tip sheet
          </Link>
        </div>

        <dl className="mt-5 grid gap-3 border-t border-border pt-5 sm:grid-cols-3">
          <div className="border border-border bg-muted p-3.5">
            <dt className="font-display text-xs font-bold text-muted-foreground">Your status</dt>
            <dd className="mt-1 flex items-center gap-2 font-display text-xl font-black text-foreground">
              {view.alive ? (
                <Shield className="size-5" aria-hidden="true" />
              ) : (
                <ShieldAlert className="size-5 text-destructive-text" aria-hidden="true" />
              )}
              <span>
                {view.alive
                  ? `${view.roundsSurvived} ${view.roundsSurvived === 1 ? 'round' : 'rounds'} survived`
                  : `Out in ${view.eliminatedRound !== null ? roundLabel(view.eliminatedRound) : 'season'}`}
              </span>
            </dd>
          </div>

          <div className="border border-border bg-muted p-3.5">
            <dt className="font-display text-xs font-bold text-muted-foreground">
              {roundLabel(view.round)} pick
            </dt>
            <dd className="mt-1 font-display text-xl font-black text-foreground">
              {view.currentPick ? view.currentPick.pickedClub : 'Not picked'}
            </dd>
          </div>

          <div className="border border-border bg-muted p-3.5">
            <dt className="font-display text-xs font-bold text-muted-foreground">
              Field remaining
            </dt>
            <dd className="mt-1 font-display text-xl font-black tabular-nums text-foreground">
              {view.entrantsCount > 0
                ? `${view.survivorsCount} of ${view.entrantsCount} alive`
                : 'Open to enter'}
            </dd>
          </div>
        </dl>
      </header>

      <RoundStrip
        season={view.season}
        round={view.round}
        rounds={view.rounds}
        basePath="/tipping/gauntlet"
      />

      {!view.alive && view.eliminatedReason ? (
        <p role="status" className={cn(alertStyles({ tone: 'outage' }), 'p-4 font-sans text-sm')}>
          {view.eliminatedReason} You can still view the fixture and your run below.
        </p>
      ) : null}

      {message ? (
        <p
          role={message.tone === 'error' ? 'alert' : 'status'}
          className={cn(alertStyles({ tone: message.tone }), 'p-4 font-sans text-sm')}
        >
          {message.text}
        </p>
      ) : null}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="space-y-6">
          {groupedMatches.map((group) => (
            <section
              key={group.key}
              aria-labelledby={`gauntlet-day-${group.key}`}
              className="space-y-3"
            >
              <h2
                id={`gauntlet-day-${group.key}`}
                className="border-b border-border pb-1.5 font-display text-xs font-extrabold uppercase tracking-[0.08em] text-muted-foreground"
              >
                {group.heading}
              </h2>

              <ol className="space-y-3">
                {group.matches.map((match) => (
                  <li
                    key={match.matchUid}
                    className="ground-white space-y-3 border border-border bg-card p-4 sm:p-5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-display text-xs font-extrabold text-foreground">
                        {formatMatchTime(match.startTimeUtc)}
                        {match.venue ? ` · ${match.venue}` : ''}
                      </span>
                      {match.locked ? (
                        <span className="inline-flex items-center gap-1 font-sans text-xs text-muted-foreground">
                          <Lock className="size-3.5" aria-hidden="true" />
                          <span>Locked</span>
                        </span>
                      ) : null}
                    </div>

                    <div className="grid grid-cols-1 items-stretch gap-3 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
                      <GauntletClubButton
                        club={match.homeTeam}
                        side="Home"
                        season={view.season}
                        picked={view.currentPick?.pickedClub === match.homeTeam}
                        usedInRound={match.homeUsedInRound}
                        matchLocked={match.locked}
                        pickLocked={pickLocked}
                        alive={view.alive}
                        busy={savingClub !== null}
                        standing={match.intel?.homeLadder ?? null}
                        form={match.intel?.homeForm ?? []}
                        onSelect={() => void selectClub(match.matchUid, match.homeTeam)}
                      />
                      <div
                        className="hidden items-center justify-center sm:flex"
                        aria-hidden="true"
                      >
                        <span className="inline-flex size-7 items-center justify-center border border-border bg-muted font-display text-xs font-extrabold text-muted-foreground">
                          v
                        </span>
                      </div>
                      <GauntletClubButton
                        club={match.awayTeam}
                        side="Away"
                        season={view.season}
                        picked={view.currentPick?.pickedClub === match.awayTeam}
                        usedInRound={match.awayUsedInRound}
                        matchLocked={match.locked}
                        pickLocked={pickLocked}
                        alive={view.alive}
                        busy={savingClub !== null}
                        standing={match.intel?.awayLadder ?? null}
                        form={match.intel?.awayForm ?? []}
                        onSelect={() => void selectClub(match.matchUid, match.awayTeam)}
                      />
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          ))}
        </div>

        <aside aria-label="Your Gauntlet run" className="space-y-5 lg:sticky lg:top-20">
          <section
            aria-labelledby="gauntlet-history-heading"
            className="ground-white border border-border bg-card p-5"
          >
            <div className="flex items-center justify-between gap-2">
              <h2
                id="gauntlet-history-heading"
                className="font-display text-base font-extrabold text-foreground"
              >
                Your Gauntlet run
              </h2>
              <span className="font-sans text-xs tabular-nums text-muted-foreground">
                {usedCount} of 18 clubs used
              </span>
            </div>

            {view.history.length === 0 ? (
              <p className="mt-3 font-sans text-xs text-muted-foreground">
                Pick any open club on the left to start your {view.season} Gauntlet run.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-border">
                {view.history.map((item) => {
                  const status = HISTORY_BADGE[item.outcome];
                  return (
                    <li
                      key={item.round}
                      className="flex items-center justify-between gap-2 py-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 font-display font-bold text-foreground">
                          <span className="text-muted-foreground">
                            {shortRoundLabel(item.round)}
                          </span>
                          {item.pickedClub ? (
                            <>
                              <ClubSquare club={item.pickedClub} />
                              <span className="truncate">{item.pickedClub}</span>
                            </>
                          ) : (
                            <span className="text-muted-foreground">No pick</span>
                          )}
                        </div>
                        {item.opponent ? (
                          <p className="mt-0.5 font-sans text-muted-foreground">
                            v {item.opponent}
                            {item.scoreLine ? ` (${item.scoreLine})` : ''}
                          </p>
                        ) : null}
                      </div>
                      <span
                        className={badgeStyles({
                          tone: status.tone,
                          size: 'xs',
                          caps: false,
                        })}
                      >
                        {status.label}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
