'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';

import { ClubSquare } from '@/components/ui/ClubSquare';
import {
  alertStyles,
  badgeStyles,
  buttonStyles,
  chipStyles,
  fieldLabelStyles,
  fieldStyles,
  textLinkStyles,
} from '@/components/ui/controlStyles';
import { EmptyState } from '@/components/ui/EmptyState';
import { WholeNumberField } from '@/components/ui/WholeNumberField';
import { authenticatedFetch } from '@/lib/authenticatedFetch';
import { cn } from '@/lib/utils';
import type { TippingRoundMatch, TippingRoundView } from '@/server/tipping/readModels';
import type { TipOutcome } from '@/server/tipping/scoring';

import { formatBounce, percent, roundLabel } from './tippingFormat';

type Draft = Record<string, { pickedClub: string | null; margin: number | null }>;

const OUTCOME_BADGE: Partial<Record<TipOutcome, { tone: 'brand' | 'muted'; label: string }>> = {
  correct: { tone: 'brand', label: 'Correct' },
  wrong: { tone: 'muted', label: 'Wrong' },
  draw: { tone: 'muted', label: 'Draw' },
  void: { tone: 'muted', label: 'Void' },
  missed: { tone: 'muted', label: 'No tip' },
  pending: { tone: 'muted', label: 'Awaiting result' },
};

const REFUSAL_TEXT = {
  locked: 'locked before it saved',
  'club-not-playing': 'that club is not in this match',
  'not-in-round': 'that match is not in this round',
} as const;

function draftFrom(view: TippingRoundView): Draft {
  return Object.fromEntries(
    view.matches.map((match) => [
      match.matchUid,
      { pickedClub: match.myTip?.pickedClub ?? null, margin: match.myTip?.margin ?? null },
    ])
  );
}

function matchName(match: TippingRoundMatch): string {
  return `${match.homeTeam} v ${match.awayTeam}`;
}

export function TipSheet({ initialView }: { initialView: TippingRoundView }): React.JSX.Element {
  const router = useRouter();
  const [view, setView] = useState(initialView);
  const [draft, setDraft] = useState<Draft>(() => draftFrom(initialView));
  const [marginError, setMarginError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const openMatches = useMemo(() => view.matches.filter((match) => !match.locked), [view.matches]);
  const changed = useMemo(
    () =>
      openMatches.filter((match) => {
        const entry = draft[match.matchUid];
        return (
          entry?.pickedClub &&
          (entry.pickedClub !== match.myTip?.pickedClub ||
            (match.isMarginMatch && entry.margin !== (match.myTip?.margin ?? null)))
        );
      }),
    [draft, openMatches]
  );
  const marginWithoutClub = openMatches.some((match) => {
    if (!match.isMarginMatch) return false;
    const entry = draft[match.matchUid];
    return !entry?.pickedClub && entry?.margin !== null && entry?.margin !== undefined;
  });
  const untipped = openMatches.filter((match) => !draft[match.matchUid]?.pickedClub).length;
  const roundIndex = view.rounds.indexOf(view.round);
  const previous = roundIndex > 0 ? view.rounds[roundIndex - 1] : null;
  const next =
    roundIndex >= 0 && roundIndex < view.rounds.length - 1 ? view.rounds[roundIndex + 1] : null;

  if (view.matches.length === 0) {
    return (
      <EmptyState
        title="No fixture yet"
        headingLevel={2}
        message={`The ${view.season} fixture is not loaded yet, so there is nothing to tip. It appears here once the AFL releases it.`}
      />
    );
  }

  async function save() {
    setSaving(true);
    setMessage(null);
    try {
      const tips = changed.map((match) => ({
        matchUid: match.matchUid,
        pickedClub: draft[match.matchUid]?.pickedClub,
        margin: match.isMarginMatch ? (draft[match.matchUid]?.margin ?? null) : null,
      }));
      const response = await authenticatedFetch(
        `/api/tipping/rounds/${view.season}/${view.round}`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ tips }),
        }
      );
      const body = (await response.json().catch(() => null)) as
        | {
            success: true;
            data: {
              saved: { matchUid: string }[];
              refused: { matchUid: string; reason: keyof typeof REFUSAL_TEXT }[];
              round: TippingRoundView | null;
            };
          }
        | { success: false; error?: string }
        | null;
      if (!response.ok || !body || !body.success) {
        setMessage({
          tone: 'error',
          text: `Tips not saved. ${body && !body.success && body.error ? body.error : 'Nothing changed. Check your connection and try again.'}`,
        });
        return;
      }
      if (body.data.round) {
        setView(body.data.round);
        setDraft(draftFrom(body.data.round));
      }
      const names = new Map(view.matches.map((match) => [match.matchUid, matchName(match)]));
      const refused = body.data.refused
        .map((tip) => `${names.get(tip.matchUid) ?? tip.matchUid}: ${REFUSAL_TEXT[tip.reason]}`)
        .join('; ');
      const saved = body.data.saved.length;
      setMessage({
        tone: refused ? 'error' : 'success',
        text: `${saved === 1 ? 'One tip' : `${saved} tips`} saved for ${roundLabel(view.round)}.${refused ? ` Not saved: ${refused}.` : ''}`,
      });
    } catch {
      setMessage({
        tone: 'error',
        text: 'Tips not saved. Check your connection and try again.',
      });
    } finally {
      setSaving(false);
    }
  }

  const tippedOpenCount = openMatches.length - untipped;
  const hasPendingSave = changed.length > 0 || marginError !== null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="font-display text-[0.6875rem] font-bold uppercase tracking-[0.1em] text-muted-foreground">
            {view.season} season
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-display text-3xl font-black tracking-[-0.03em] text-foreground">
              {roundLabel(view.round)}
            </h1>
            {openMatches.length > 0 ? (
              <span
                className={badgeStyles({
                  tone: untipped === 0 ? 'brand' : 'neutral',
                  size: 'md',
                  caps: false,
                })}
              >
                {untipped === 0
                  ? `All ${openMatches.length} tipped`
                  : `${tippedOpenCount} of ${openMatches.length} tipped`}
              </span>
            ) : null}
          </div>
        </div>
        <nav aria-label="Rounds" className="flex flex-wrap items-center gap-2">
          {previous !== null ? (
            <Link
              href={`/tipping/play?season=${view.season}&round=${previous}`}
              className={buttonStyles({ variant: 'outline', size: 'sm' })}
            >
              {roundLabel(previous)}
            </Link>
          ) : null}
          {view.rounds.length > 1 ? (
            <select
              aria-label="Jump to round"
              value={view.round}
              onChange={(event) =>
                router.push(`/tipping/play?season=${view.season}&round=${event.target.value}`)
              }
              className={cn(fieldStyles(), 'h-9 w-auto min-w-32 px-2.5 py-1 text-base sm:text-sm')}
            >
              {view.rounds.map((r) => (
                <option key={r} value={r}>
                  {roundLabel(r)}
                </option>
              ))}
            </select>
          ) : null}
          {next !== null ? (
            <Link
              href={`/tipping/play?season=${view.season}&round=${next}`}
              className={buttonStyles({ variant: 'outline', size: 'sm' })}
            >
              {roundLabel(next)}
            </Link>
          ) : null}
        </nav>
      </div>

      <p className="font-sans text-sm text-muted-foreground">
        {view.nextLockAt
          ? `Each match locks at its bounce. Next lock: ${formatBounce(view.nextLockAt)}.`
          : 'Every match in this round has locked.'}{' '}
        {view.matches.some((match) => match.outcome !== 'open' && match.outcome !== 'pending')
          ? `${view.correct} correct so far.`
          : ''}
      </p>

      <ol className="divide-y divide-border border border-border bg-card">
        {view.matches.map((match) => {
          const entry = draft[match.matchUid];
          const badge = match.locked ? OUTCOME_BADGE[match.outcome] : undefined;
          return (
            <li key={match.matchUid} className="space-y-3 p-4 sm:p-6">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="font-display text-base font-extrabold text-foreground">
                  {matchName(match)}
                </h2>
                <p className="font-sans text-sm text-muted-foreground">
                  {formatBounce(match.startTimeUtc)}, {match.venue}
                </p>
              </div>

              {match.locked ? (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 font-sans text-sm">
                  {match.homePoints !== null && match.awayPoints !== null ? (
                    <span className="tabular-nums text-foreground">
                      {match.homeTeam} {match.homePoints}–{match.awayPoints} {match.awayTeam}
                    </span>
                  ) : (
                    <span className="text-foreground">Locked</span>
                  )}
                  <span className="text-foreground">
                    {match.myTip ? (
                      <>
                        Your tip:{' '}
                        <strong className="font-semibold">{match.myTip.pickedClub}</strong>
                        {match.isMarginMatch && match.myTip.margin !== null
                          ? ` by ${match.myTip.margin}`
                          : ''}
                      </>
                    ) : (
                      'You did not tip this match.'
                    )}
                  </span>
                  {badge ? (
                    <span className={badgeStyles({ tone: badge.tone, caps: false })}>
                      {badge.label}
                    </span>
                  ) : null}
                  {match.split && match.split.total > 0 ? (
                    <span className="text-muted-foreground">
                      {percent(match.split.home, match.split.total)}% tipped {match.homeTeam},{' '}
                      {percent(match.split.away, match.split.total)}% {match.awayTeam}
                    </span>
                  ) : null}
                </div>
              ) : (
                <fieldset className="space-y-3">
                  <legend className="sr-only">Tip the winner of {matchName(match)}</legend>
                  <div className="flex flex-wrap gap-2">
                    {[match.homeTeam, match.awayTeam].map((club) => {
                      const picked = entry?.pickedClub === club;
                      return (
                        <button
                          key={club}
                          type="button"
                          aria-pressed={picked}
                          onClick={() =>
                            setDraft((current) => ({
                              ...current,
                              [match.matchUid]: {
                                pickedClub: club,
                                margin: current[match.matchUid]?.margin ?? null,
                              },
                            }))
                          }
                          className={cn(chipStyles({ picked }), 'min-w-40 justify-start')}
                        >
                          <ClubSquare club={club} />
                          <span>{club}</span>
                        </button>
                      );
                    })}
                  </div>
                  {match.isMarginMatch ? (
                    <WholeNumberField
                      id={`margin-${match.matchUid}`}
                      label="Winning margin"
                      hint="The first match of the round breaks ties: the closer your margin, the better."
                      optional
                      min={0}
                      max={300}
                      value={entry?.margin ?? null}
                      onValueChange={(margin) =>
                        setDraft((current) => ({
                          ...current,
                          [match.matchUid]: {
                            pickedClub: current[match.matchUid]?.pickedClub ?? null,
                            margin,
                          },
                        }))
                      }
                      onErrorChange={(_, error) => setMarginError(error)}
                      className="flex max-w-80 flex-col gap-2"
                      labelClassName={fieldLabelStyles}
                      inputClassName={cn(fieldStyles(), 'max-w-32')}
                    />
                  ) : null}
                </fieldset>
              )}
            </li>
          );
        })}
      </ol>

      {message ? (
        <p
          role={message.tone === 'error' ? 'alert' : 'status'}
          className={cn(alertStyles({ tone: message.tone }), 'p-4 font-sans text-sm')}
        >
          {message.text}
        </p>
      ) : null}

      {openMatches.length > 0 ? (
        <div
          data-sticky-save={hasPendingSave ? 'true' : 'false'}
          className={cn(
            'flex flex-wrap items-center gap-4',
            hasPendingSave &&
              'sticky bottom-4 z-20 rounded-cut border-2 border-foreground bg-card px-4 py-3 shadow-hard'
          )}
        >
          <button
            type="button"
            onClick={save}
            disabled={saving || changed.length === 0 || marginError !== null}
            aria-describedby="tip-save-status"
            className={buttonStyles({ variant: 'primary' })}
          >
            {saving ? 'Saving tips' : 'Save tips'}
          </button>
          <p id="tip-save-status" className="font-sans text-sm text-muted-foreground">
            {marginError
              ? 'Fix the margin before saving.'
              : changed.length === 0
                ? marginWithoutClub
                  ? 'Pick a winner on the margin match to save your margin.'
                  : untipped > 0
                    ? `${untipped === 1 ? 'One match' : `${untipped} matches`} still to tip.`
                    : 'No changes to save.'
                : `${changed.length === 1 ? 'One change' : `${changed.length} changes`} to save.`}
          </p>
        </div>
      ) : null}

      <p className="font-sans text-sm text-muted-foreground">
        Your tips count in every comp you are in.{' '}
        <Link href="/tipping/comps" className={textLinkStyles}>
          See your comps
        </Link>
      </p>
    </div>
  );
}
