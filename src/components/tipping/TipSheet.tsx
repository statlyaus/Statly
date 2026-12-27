'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { RotateCcw } from 'lucide-react';

import { roundIn, roundName } from '@/components/aflFixture/roundNames';
import {
  alertStyles,
  badgeStyles,
  buttonStyles,
  textLinkStyles,
} from '@/components/ui/controlStyles';
import { EmptyState } from '@/components/ui/EmptyState';
import { useLeaveGuard } from '@/components/ui/useLeaveGuard';
import { getTeamAbbreviation } from '@/lib/teamLogos';
import { clearTippingJokerRound, saveRoundTips, setTippingJokerRound } from '@/lib/tippingClient';
import { cn } from '@/lib/utils';
import type { GauntletCard } from '@/server/tipping/gauntletView';
import type {
  TippingCompSummary,
  TippingRoundMatch,
  TippingRoundView,
} from '@/server/tipping/readModels';

import { MatchDayHeading } from './sheet/matchCardParts';
import { MatchTipCard } from './sheet/MatchTipCard';
import { RoundStrip } from './sheet/RoundStrip';
import { TipSetPicker } from './sheet/TipSetPicker';
import { TipReminderSwitch } from './sheet/TipReminderSwitch';
import { TipSheetSidebar } from './sheet/TipSheetSidebar';
import { useNowMs } from './sheet/useNowMs';
import { formatBounce, formatMatchDayKey } from './tippingFormat';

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
  remindersOn = false,
  sentToUsual = false,
}: {
  readonly initialView: TippingRoundView;
  readonly comps?: readonly TippingCompSummary[];
  readonly gauntlet?: GauntletCard | null;
  readonly remindersOn?: boolean;
  /** Came from a link to a comp's own tips that are not on. */
  readonly sentToUsual?: boolean;
}): React.JSX.Element {
  const [view, setView] = useState(initialView);
  const comp = view.comp ?? null;
  const ownTipComps = (comps ?? []).filter((c) => c.ownTips && c.season === view.season);
  const [draft, setDraft] = useState<Draft>(() => draftFrom(initialView));
  const [marginError, setMarginError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const nowMs = useNowMs();

  const [jokerRound, setJokerRound] = useState<number | null>(initialView.jokerRound ?? null);
  const [jokerBusy, setJokerBusy] = useState(false);
  const [jokerError, setJokerError] = useState<string | null>(null);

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

  const { go, dialog } = useLeaveGuard({
    active: changed.length > 0,
    description: `${changed.length === 1 ? 'One tip is' : `${changed.length} tips are`} not saved yet and will be lost.`,
    cancelLabel: 'Keep tipping',
  });

  const marginWithoutClub = openMatches.some((match) => {
    if (!match.isMarginMatch) return false;
    const entry = draft[match.matchUid];
    return !entry?.pickedClub && entry?.margin !== null && entry?.margin !== undefined;
  });
  const untipped = openMatches.filter((match) => !draft[match.matchUid]?.pickedClub).length;

  const groupedMatches = useMemo(() => {
    const groups: { key: string; matches: TippingRoundMatch[] }[] = [];
    for (const match of view.matches) {
      const key = formatMatchDayKey(match.startTimeUtc);
      const last = groups[groups.length - 1];
      if (last && last.key === key) {
        last.matches.push(match);
      } else {
        groups.push({
          key,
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
      const result = await saveRoundTips({
        season: view.season,
        round: view.round,
        tips,
        ...(comp ? { compId: comp.id } : {}),
      });
      if (!result.ok) {
        setMessage({
          tone: 'error',
          text:
            comp && result.code === 'not-found'
              ? `Tips not saved. You are no longer in ${comp.name}.`
              : `Tips not saved. ${result.error}`,
        });
        return;
      }
      if (result.data.round) {
        setView(result.data.round);
        setDraft(draftFrom(result.data.round));
      }
      const names = new Map(view.matches.map((match) => [match.matchUid, matchName(match)]));
      const refused = result.data.refused
        .map((tip) => `${names.get(tip.matchUid) ?? tip.matchUid}: ${REFUSAL_TEXT[tip.reason]}`)
        .join('; ');
      const saved = result.data.saved.length;
      setMessage({
        tone: refused ? 'error' : 'success',
        text: `${saved === 1 ? 'One tip' : `${saved} tips`} saved for ${roundName(roundIn(view.round, view.lastHomeAwayRound))}${comp ? ` in ${comp.name}` : ''}.${refused ? ` Not saved: ${refused}.` : ''}`,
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
      const result = activeHere
        ? await clearTippingJokerRound({ season: view.season })
        : await setTippingJokerRound({ season: view.season, round: view.round });
      if (!result.ok) {
        setJokerError(result.error);
        return;
      }
      setJokerRound(activeHere ? null : view.round);
    } finally {
      setJokerBusy(false);
    }
  }

  const tippedOpenCount = openMatches.length - untipped;
  const hasPendingSave = changed.length > 0 || marginError !== null;

  return (
    <div className="space-y-6">
      {dialog}
      {/* Header + Round Strip */}
      <header className="space-y-4">
        <TipSetPicker
          comps={ownTipComps}
          selectedId={comp?.id ?? null}
          onSelect={(id) =>
            void go(
              `/tipping/play?season=${view.season}&round=${view.round}${id ? `&comp=${id}` : ''}`
            )
          }
        />

        {sentToUsual ? (
          <p role="status" className={cn(alertStyles({ tone: 'info' }), 'p-4 font-sans text-sm')}>
            You don’t have different tips for that comp. These are your usual tips.
          </p>
        ) : null}

        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1">
            <p className="font-display text-[0.6875rem] font-bold uppercase tracking-[0.1em] text-muted-foreground">
              {view.season} season
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="heading-page text-foreground">
                {roundName(roundIn(view.round, view.lastHomeAwayRound))}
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

          {openMatches.length > 0 && !comp ? (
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
          compId={comp?.id}
          rounds={view.rounds}
          lastHomeAwayRound={view.lastHomeAwayRound}
          summaries={roundSummariesWithJoker}
          onJump={(href) => void go(href)}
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
              <MatchDayHeading
                id={`match-day-${group.key}`}
                level="h2"
                startTimeUtc={group.matches[0].startTimeUtc}
                matches={group.matches.length}
              />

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
                      usualTip={match.usualTip ?? null}
                      onUseUsual={() =>
                        setDraft((current) => ({
                          ...current,
                          [match.matchUid]: {
                            pickedClub: match.usualTip?.pickedClub ?? null,
                            margin: match.usualTip?.margin ?? null,
                          },
                        }))
                      }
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
                  'sticky bottom-4 z-20 rounded-cut-float border border-border bg-card px-4 py-3 shadow-hard'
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

          {comp ? (
            <p className="font-sans text-sm text-muted-foreground">
              <Link href={`/tipping/comps/${comp.id}`} className={textLinkStyles}>
                Open {comp.name}
              </Link>{' '}
              to see its ladder or go back to your usual tips.
            </p>
          ) : (
            <>
              <TipReminderSwitch initialOn={remindersOn} />
              <p className="font-sans text-sm text-muted-foreground">
                {ownTipComps.length > 0
                  ? 'Your usual tips count in every comp, except where you have picked something different.'
                  : 'Your tips count in every comp you are in.'}{' '}
                <Link href="/tipping/comps" className={textLinkStyles}>
                  See your comps
                </Link>
              </p>
            </>
          )}
        </div>

        <TipSheetSidebar
          season={view.season}
          round={view.round}
          lastHomeAwayRound={view.lastHomeAwayRound}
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
