'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { RotateCcw } from 'lucide-react';

import {
  alertStyles,
  badgeStyles,
  buttonStyles,
  textLinkStyles,
} from '@/components/ui/controlStyles';
import { EmptyState } from '@/components/ui/EmptyState';
import { authenticatedFetch } from '@/lib/authenticatedFetch';
import { getTeamAbbreviation } from '@/lib/teamLogos';
import { cn } from '@/lib/utils';
import type { GauntletView } from '@/server/tipping/gauntlet';
import type {
  TippingCompSummary,
  TippingRoundMatch,
  TippingRoundView,
} from '@/server/tipping/readModels';

import { MatchTipCard } from './sheet/MatchTipCard';
import { RoundStrip } from './sheet/RoundStrip';
import { TipSheetSidebar } from './sheet/TipSheetSidebar';
import {
  formatBounce,
  formatMatchDayHeading,
  formatMatchDayKey,
  roundLabel,
} from './tippingFormat';

type Draft = Record<string, { pickedClub: string | null; margin: number | null }>;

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

export function TipSheet({
  initialView,
  comps,
  gauntlet,
}: {
  readonly initialView: TippingRoundView;
  readonly comps?: readonly TippingCompSummary[];
  readonly gauntlet?: GauntletView | null;
}): React.JSX.Element {
  const [view, setView] = useState(initialView);
  const [draft, setDraft] = useState<Draft>(() => draftFrom(initialView));
  const [marginError, setMarginError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [nowMs, setNowMs] = useState<number | null>(null);

  const [jokerRound, setJokerRound] = useState<number | null>(initialView.jokerRound ?? null);
  const [jokerBusy, setJokerBusy] = useState(false);
  const [jokerError, setJokerError] = useState<string | null>(null);

  useEffect(() => {
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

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

  // Warn before leaving the page with unsaved tips so nobody loses picks before bounce.
  useEffect(() => {
    if (changed.length === 0) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [changed.length]);

  const marginWithoutClub = openMatches.some((match) => {
    if (!match.isMarginMatch) return false;
    const entry = draft[match.matchUid];
    return !entry?.pickedClub && entry?.margin !== null && entry?.margin !== undefined;
  });
  const untipped = openMatches.filter((match) => !draft[match.matchUid]?.pickedClub).length;

  const groupedMatches = useMemo(() => {
    const groups: { key: string; heading: string; matches: TippingRoundMatch[] }[] = [];
    for (const match of view.matches) {
      const key = formatMatchDayKey(match.startTimeUtc);
      const last = groups[groups.length - 1];
      if (last && last.key === key) {
        last.matches.push(match);
      } else {
        groups.push({
          key,
          heading: formatMatchDayHeading(match.startTimeUtc),
          matches: [match],
        });
      }
    }
    return groups;
  }, [view.matches]);

  const marginSummary = useMemo(() => {
    const marginMatch = view.matches.find((m) => m.isMarginMatch);
    if (!marginMatch) return null;
    const entry = draft[marginMatch.matchUid];
    const club = marginMatch.locked ? marginMatch.myTip?.pickedClub : entry?.pickedClub;
    const val = marginMatch.locked ? marginMatch.myTip?.margin : entry?.margin;
    if (!club) return 'Not set';
    return val !== null && val !== undefined
      ? `${getTeamAbbreviation(club)} by ${val}`
      : `${getTeamAbbreviation(club)} (no margin)`;
  }, [draft, view.matches]);

  const totalTipped = view.matches.filter((match) =>
    match.locked ? Boolean(match.myTip) : Boolean(draft[match.matchUid]?.pickedClub)
  ).length;
  const roundSummariesWithJoker = useMemo(
    () =>
      view.roundSummaries?.map((summary) => ({
        ...summary,
        isJoker: jokerRound === summary.round,
        tippedCount: summary.round === view.round ? totalTipped : summary.tippedCount,
      })),
    [jokerRound, totalTipped, view.round, view.roundSummaries]
  );

  if (view.matches.length === 0) {
    return (
      <EmptyState
        title="No fixture yet"
        headingLevel={2}
        message={`The ${view.season} fixture is not loaded yet, so there is nothing to tip. It appears here once the AFL releases it.`}
      />
    );
  }

  function quickFill(side: 'home' | 'away') {
    setDraft((current) => {
      const next = { ...current };
      for (const match of openMatches) {
        next[match.matchUid] = {
          pickedClub: side === 'home' ? match.homeTeam : match.awayTeam,
          margin: current[match.matchUid]?.margin ?? null,
        };
      }
      return next;
    });
    setMessage(null);
  }

  function discardChanges() {
    setDraft(draftFrom(view));
    setMarginError(null);
    setMessage(null);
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

  async function toggleJoker() {
    setJokerBusy(true);
    setJokerError(null);
    const activeHere = jokerRound === view.round;
    try {
      const response = await authenticatedFetch('/api/tipping/joker', {
        method: activeHere ? 'DELETE' : 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          activeHere ? { season: view.season } : { season: view.season, round: view.round }
        ),
      });
      const body = (await response.json().catch(() => null)) as
        { success: true } | { success: false; error?: string } | null;
      if (!response.ok || !body?.success) {
        setJokerError(
          body && !body.success && body.error
            ? body.error
            : 'Joker could not be updated. Try again.'
        );
        return;
      }
      setJokerRound(activeHere ? null : view.round);
    } catch {
      setJokerError('Joker could not be updated. Check your connection and try again.');
    } finally {
      setJokerBusy(false);
    }
  }

  const tippedOpenCount = openMatches.length - untipped;
  const hasPendingSave = changed.length > 0 || marginError !== null;

  return (
    <div className="space-y-6">
      {/* Header + Round Strip */}
      <header className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1">
            <p className="font-display text-[0.6875rem] font-bold uppercase tracking-[0.1em] text-muted-foreground">
              {view.season} season
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="font-display text-3xl font-black tracking-[-0.03em] text-foreground sm:text-4xl">
                {roundLabel(view.round)}
              </h1>
              {openMatches.length > 0 ? (
                <span
                  className={badgeStyles({
                    tone: untipped === 0 ? 'accent' : 'neutral',
                    size: 'md',
                    caps: false,
                  })}
                >
                  {untipped === 0
                    ? `All ${openMatches.length} tipped`
                    : `${tippedOpenCount} of ${openMatches.length} tipped`}
                </span>
              ) : null}
              {jokerRound === view.round ? (
                <span className={badgeStyles({ tone: 'accent', size: 'sm' })}>2× Joker</span>
              ) : null}
            </div>
            <p className="font-sans text-sm text-muted-foreground">
              {view.nextLockAt
                ? `Each match locks at its bounce. Next lock: ${formatBounce(view.nextLockAt)}.`
                : 'Every match in this round has locked.'}{' '}
              {view.matches.some((match) => match.outcome !== 'open' && match.outcome !== 'pending')
                ? `${view.correct} correct so far.`
                : ''}
            </p>
          </div>

          {openMatches.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => quickFill('home')}
                className={buttonStyles({ variant: 'outline', size: 'sm' })}
              >
                Tip all home
              </button>
              <button
                type="button"
                onClick={() => quickFill('away')}
                className={buttonStyles({ variant: 'outline', size: 'sm' })}
              >
                Tip all away
              </button>
            </div>
          ) : null}
        </div>

        <RoundStrip
          season={view.season}
          round={view.round}
          rounds={view.rounds}
          summaries={roundSummariesWithJoker}
        />
      </header>

      {/* Main 2-column layout: Day-grouped H2H Match Cards + Sticky Right Rail */}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="space-y-6">
          {groupedMatches.map((group) => (
            <section
              key={group.key}
              aria-labelledby={`match-day-${group.key}`}
              className="space-y-3"
            >
              <div className="flex items-center justify-between gap-2 border-b border-border pb-1.5">
                <h2
                  id={`match-day-${group.key}`}
                  className="font-display text-xs font-extrabold uppercase tracking-[0.08em] text-muted-foreground"
                >
                  {group.heading}
                </h2>
                <span className="font-sans text-xs tabular-nums text-muted-foreground">
                  {group.matches.length} {group.matches.length === 1 ? 'match' : 'matches'}
                </span>
              </div>

              <ol className="space-y-3">
                {group.matches.map((match) => {
                  const entry = draft[match.matchUid];
                  return (
                    <MatchTipCard
                      key={match.matchUid}
                      match={match}
                      pickedClub={entry?.pickedClub ?? null}
                      margin={entry?.margin ?? null}
                      season={view.season}
                      nowMs={nowMs}
                      onPickClub={(club) =>
                        setDraft((current) => ({
                          ...current,
                          [match.matchUid]: {
                            pickedClub: club,
                            margin: current[match.matchUid]?.margin ?? null,
                          },
                        }))
                      }
                      onMarginChange={(margin) =>
                        setDraft((current) => ({
                          ...current,
                          [match.matchUid]: {
                            pickedClub: current[match.matchUid]?.pickedClub ?? null,
                            margin,
                          },
                        }))
                      }
                      onMarginErrorChange={setMarginError}
                    />
                  );
                })}
              </ol>
            </section>
          ))}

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
                'flex flex-wrap items-center justify-between gap-4',
                hasPendingSave &&
                  'sticky bottom-4 z-20 rounded-cut border-2 border-foreground bg-card px-4 py-3 shadow-hard'
              )}
            >
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={save}
                  disabled={saving || changed.length === 0 || marginError !== null}
                  aria-describedby="tip-save-status"
                  className={buttonStyles({ variant: 'primary' })}
                >
                  {saving ? 'Saving tips' : 'Save tips'}
                </button>
                {hasPendingSave ? (
                  <button
                    type="button"
                    onClick={discardChanges}
                    disabled={saving}
                    className={buttonStyles({ variant: 'outline', size: 'sm' })}
                  >
                    <RotateCcw className="size-3.5" aria-hidden="true" />
                    <span>Discard</span>
                  </button>
                ) : null}
              </div>
              <p id="tip-save-status" className="font-sans text-sm text-muted-foreground">
                {marginError
                  ? 'Fix the margin before saving.'
                  : changed.length === 0
                    ? marginWithoutClub
                      ? 'Pick a winner on the margin match to save your margin.'
                      : untipped > 0
                        ? `${untipped === 1 ? 'One match' : `${untipped} matches`} still to tip.`
                        : 'All changes saved.'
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

        <TipSheetSidebar
          season={view.season}
          round={view.round}
          tippedCount={totalTipped}
          totalMatches={view.matches.length}
          correctCount={view.correct}
          nextLockAt={view.nextLockAt}
          nowMs={nowMs}
          marginSummary={marginSummary}
          seasonPulse={view.seasonPulse}
          comps={comps}
          gauntlet={gauntlet}
          jokerRound={jokerRound}
          jokerLocked={Boolean(view.jokerLocked)}
          firstMatchLocked={Boolean(view.firstMatchLocked)}
          jokerBusy={jokerBusy}
          jokerError={jokerError}
          onToggleJoker={() => void toggleJoker()}
        />
      </div>
    </div>
  );
}
