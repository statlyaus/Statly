'use client';

import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { Fragment, type ReactNode } from 'react';

import {
  CategoryBoxScore,
  TeamMark,
  type BoxScoreCategory,
  type CategoryResult,
} from '@/components/scores/MatchupScore';
import { disclosureSummary } from '@/components/ui/Disclosure';
import { buttonStyles, focusOutline } from '@/components/ui/controlStyles';
import { compareCategoryValues } from '@/lib/leagues/categoryDirections';
import { cn } from '@/lib/utils';
import type { LeagueCategoryColumnDto } from '@/types/leaguePlayerStats';

import { matchCentreHref } from '../standings/standingsFormat';
import {
  describeRecord,
  formatWhen,
  type MatchupComparison,
  type MyTeamData,
  type SaveState,
} from './myTeamHelpers';
import { FindPlayerLink } from './MyTeamTableParts';
import type { summarizeLineup } from './myTeamLineup';

/** The My Team header: this round's matchup, then the lineup's readiness, lock and save state. */

export function MatchupStrip({
  data,
  leagueId,
}: {
  data: MyTeamData;
  leagueId: string;
}): React.JSX.Element | null {
  const team = data.team;
  const opponent = data.opponentTeam;
  if (!team) return null;
  return (
    <div className="flex flex-col gap-3 border-b border-border px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-center gap-3">
        <TeamMark
          teamName={team.teamName}
          logoUrl={team.logoUrl}
          logoFraming={team.logoFraming}
          side={opponent ? 'cobalt' : 'ink'}
        />
        <div className="min-w-0">
          <p className="truncate font-display text-lg font-bold leading-tight text-foreground max-md:whitespace-normal max-md:break-words">
            {team.teamName}
          </p>
          <p className="text-xs text-muted-foreground">
            {describeRecord(team) ?? 'No results yet'}
          </p>
        </div>
      </div>
      {opponent ? (
        <div className="flex min-w-0 items-center gap-3 sm:justify-end">
          <span className="text-xs font-semibold text-muted-foreground">vs</span>
          <div className="min-w-0 sm:text-right">
            <p className="truncate font-semibold text-foreground max-md:whitespace-normal max-md:break-words">
              {opponent.teamName}
            </p>
            <p className="text-xs text-muted-foreground">
              {describeRecord(opponent) ?? 'No results yet'}
            </p>
          </div>
          <TeamMark
            teamName={opponent.teamName}
            logoUrl={opponent.logoUrl}
            logoFraming={opponent.logoFraming}
          />
          <Link
            href={matchCentreHref(
              leagueId,
              data.requestedRound,
              data.context?.matchupId ?? undefined
            )}
            className={`inline-flex min-h-11 shrink-0 items-center gap-0.5 rounded-cut px-2 text-sm font-semibold text-foreground hover:bg-muted ${focusOutline}`}
          >
            Matchup
            <ChevronRight aria-hidden="true" className="size-4" />
          </Link>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">
          {data.context?.lockState === 'NO_MATCHUP'
            ? 'No matchup this round'
            : 'Opponent to be confirmed'}
        </p>
      )}
    </div>
  );
}

export function ReadinessRow({
  leagueId,
  data,
  summary,
  selectedIds,
  editable,
  saveState,
  dirty,
  outOfPosition,
  firstEditableRound,
  onFill,
  canFill,
  onReplace,
  canReplace,
  noFitSlots,
  onGoToRound,
  timeZone,
  viewOnly = false,
}: {
  leagueId: string;
  data: MyTeamData;
  summary: ReturnType<typeof summarizeLineup>;
  selectedIds: ReadonlySet<string>;
  editable: boolean;
  saveState: SaveState;
  dirty: boolean;
  outOfPosition: number;
  canFill: boolean;
  onReplace: () => void;
  canReplace: boolean;
  noFitSlots: readonly string[];
  firstEditableRound: number | null;
  onFill: () => void;
  onGoToRound: (round: number) => void;
  timeZone?: string;
  /** Another coach's team. */
  viewOnly?: boolean;
}): React.JSX.Element {
  const lockState = data.context?.lockState ?? null;
  const flagged = data.rosterPlayers.filter(
    (player) => selectedIds.has(player.playerId) && (player.bye || player.injury?.blocksSelection)
  ).length;
  const lockText = data.context?.lockAt
    ? `Locks ${formatWhen(data.context.lockAt, timeZone)}`
    : data.lockPolicy === 'INDIVIDUAL_GAME_START'
      ? 'Each player locks at their game start'
      : 'Lock time to be confirmed';

  let status: ReactNode;
  if (lockState === 'LOCKED') status = <StatusDot tone="neutral" label="Locked" />;
  else if (lockState === 'NO_MATCHUP') status = <StatusDot tone="neutral" label="No matchup" />;
  else if (lockState === 'TIMING_UNAVAILABLE')
    status = <StatusDot tone="neutral" label="Read only" />;
  else if (outOfPosition > 0) {
    status = <StatusDot tone="warn" label={`${outOfPosition} out of position`} />;
  } else if (summary.emptyField > 0) {
    status = (
      <StatusDot
        tone="warn"
        label={`${summary.emptyField} empty ${summary.emptyField === 1 ? 'spot' : 'spots'}`}
      />
    );
  } else status = <StatusDot tone="good" label="Ready" />;

  const saveText = viewOnly
    ? null
    : dirty
      ? 'Changes not confirmed'
      : saveState.kind === 'saved'
        ? `Confirmed ${saveState.at.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' })}`
        : data.savedRound
          ? 'Confirmed'
          : null;

  const notes: string[] = [];
  if (lockState === 'TIMING_UNAVAILABLE') {
    notes.push(
      `Official AFL match times aren't available right now, so we can't tell which players have started.${viewOnly ? '' : " Changes are paused until they're back."}`
    );
  }
  if (viewOnly && !data.savedRound && data.defaultSource) {
    const started =
      lockState === 'LOCKED' ||
      Boolean(data.context?.startsAt && new Date(data.context.startsAt) <= new Date());
    notes.push(
      started
        ? 'No lineup is saved for this round. This is a guess from the squad they have now.'
        : data.defaultSource === 'CARRIED'
          ? `Not confirmed yet. This is their Round ${data.carriedFromRound ?? data.requestedRound - 1} team, gaps filled by position.`
          : 'Not confirmed yet. This is picked by position from their fit players.'
    );
  } else if (!data.savedRound && data.defaultSource === 'CARRIED') {
    notes.push(
      `Default: your Round ${data.carriedFromRound ?? data.requestedRound - 1} team, gaps filled by position. Used automatically unless you change it.`
    );
  } else if (!data.savedRound && data.defaultSource === 'AUTO') {
    notes.push(
      'Default: picked by position from your fit players. Used automatically unless you change it.'
    );
  }
  if (noFitSlots.length > 0) {
    notes.push(`No one fit in your squad can play ${noFitSlots.join(' or ')}.`);
  }
  if (data.setupRequired) {
    notes.push(
      data.canManageCompetition
        ? 'Publish the competition in League settings to add opponents, dates and lock times.'
        : 'Opponents, dates and lock times appear once the commissioner publishes the competition.'
    );
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-3">
        <div className="flex min-w-0 flex-wrap items-center gap-x-6 gap-y-2">
          {status}
          <dl className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
            <div className="flex gap-1">
              <dt className="text-muted-foreground">On field</dt>
              <dd className="font-semibold tabular-nums text-foreground">
                {summary.onField} of {summary.fieldSpots}
              </dd>
            </div>
            {summary.interchangeSpots > 0 ? (
              <div className="flex gap-1">
                <dt className="text-muted-foreground">Interchange</dt>
                <dd className="font-semibold tabular-nums text-foreground">
                  {summary.interchange} of {summary.interchangeSpots}
                </dd>
              </div>
            ) : null}
            {flagged > 0 ? (
              <div className="flex gap-1">
                <dt className="text-muted-foreground">Bye or injured</dt>
                <dd className="font-semibold tabular-nums text-destructive-text">{flagged}</dd>
              </div>
            ) : null}
            <div className="flex gap-1">
              <dt className="sr-only">Lock</dt>
              <dd className="text-muted-foreground">{lockText}</dd>
            </div>
          </dl>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {saveText ? (
            <p
              role="status"
              className={`text-xs ${dirty ? 'font-semibold text-warning-text' : 'text-muted-foreground'}`}
            >
              {saveText}
            </p>
          ) : null}
          {editable && canReplace ? (
            <button type="button" onClick={onReplace} className={buttonStyles()}>
              Replace bye and injured
            </button>
          ) : null}
          {editable && canFill ? (
            <button type="button" onClick={onFill} className={buttonStyles({ variant: 'primary' })}>
              Fill empty spots
            </button>
          ) : null}
          {!viewOnly &&
          !editable &&
          firstEditableRound !== null &&
          firstEditableRound !== data.requestedRound ? (
            <button
              type="button"
              onClick={() => onGoToRound(firstEditableRound)}
              className={buttonStyles({ variant: 'primary' })}
            >
              Set Round {firstEditableRound} team
            </button>
          ) : null}
        </div>
      </div>
      {notes.length > 0 ? (
        <p className="border-t border-border px-4 py-2 text-sm text-muted-foreground">
          {notes.join(' ')}
          {noFitSlots.map((slot) => (
            <Fragment key={slot}>
              {' '}
              <FindPlayerLink leagueId={leagueId} slot={slot} />
            </Fragment>
          ))}
        </p>
      ) : null}
    </>
  );
}

export function MatchupComparisonDisclosure({
  comparison,
  round,
  statColumns,
  onFieldTotals,
}: {
  comparison: MatchupComparison | null;
  round: number;
  statColumns: readonly LeagueCategoryColumnDto[];
  onFieldTotals: ReadonlyArray<number | null>;
}): React.JSX.Element | null {
  if (!comparison || comparison.categories.length === 0) return null;

  const summaryText =
    comparison.mode === 'open'
      ? `Compare starter averages with ${comparison.opponentName}`
      : `Round ${round} category scores vs ${comparison.opponentName}`;

  const categories: BoxScoreCategory[] = comparison.categories.map((category) => {
    if (comparison.mode === 'live') {
      return {
        key: category.key,
        label: category.label,
        shortLabel: category.shortLabel,
        yourValue: category.yourValue,
        opponentValue: category.opponentValue,
        result: category.result ?? 'pending',
      };
    }

    const columnIndex = statColumns.findIndex((column) => column.key === category.key);
    const yourValue = columnIndex >= 0 ? (onFieldTotals[columnIndex] ?? null) : null;
    const opponentValue = category.opponentValue;
    let result: CategoryResult = 'pending';
    if (yourValue !== null && opponentValue !== null) {
      const winner = compareCategoryValues(yourValue, opponentValue, category.direction);
      result = winner === 'home' ? 'won' : winner === 'away' ? 'lost' : 'drawn';
    }
    return {
      key: category.key,
      label: category.label,
      shortLabel: category.shortLabel,
      yourValue,
      opponentValue,
      result,
    };
  });

  return (
    <details className="border-t border-border">
      <summary className={cn(disclosureSummary, 'px-4 text-sm font-semibold text-foreground')}>
        {summaryText}
      </summary>
      <div className="px-4 pb-3 pt-1">
        <CategoryBoxScore
          caption={summaryText}
          categories={categories}
          bothForfeited={comparison.bothForfeited}
        />
      </div>
    </details>
  );
}

export function StatusDot({
  tone,
  label,
}: {
  tone: 'good' | 'warn' | 'neutral';
  label: string;
}): React.JSX.Element {
  const dot =
    tone === 'good' ? 'bg-success' : tone === 'warn' ? 'bg-warning-text' : 'bg-muted-foreground';
  return (
    <span className="inline-flex items-center gap-2 font-display text-lg font-bold text-foreground">
      <span aria-hidden="true" className={`size-2.5 rounded-full ${dot}`} />
      {label}
    </span>
  );
}
