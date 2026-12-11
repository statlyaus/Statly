'use client';

import { ChevronRight, Lock } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

import {
  clubRecordSrText,
  formatClubRecord,
  type ClubRecord,
} from '@/components/league/noLosers/noLosersDisplay';
import { TeamMark } from '@/components/scores/MatchupScore';
import { ClubSquare } from '@/components/ui/ClubSquare';
import { buttonStyles } from '@/components/ui/controlStyles';
import { getTeamAbbreviation } from '@/lib/teamLogos';

import type { LineupFieldSpot } from '../matchups/lineupBuilderTypes';
import {
  describeRecord,
  formatGameTime,
  formatWhen,
  type MyTeamData,
  type SaveState,
  type SquadPlayer,
} from './myTeamHelpers';
import { summarizeLineup } from './myTeamLineup';

export function GroupRow({ label, statCount }: { label: string; statCount: number }) {
  // One row per breakpoint, each spanning exactly the visible columns (the opponent column
  // appears from sm), so the fixed table layout gains no phantom columns.
  const variants = [
    { className: 'bg-muted sm:hidden', span: 3 + statCount },
    { className: 'hidden bg-muted sm:table-row', span: 4 + statCount },
  ];
  return (
    <>
      {variants.map((variant) => (
        <tr key={variant.className} className={variant.className}>
          <th
            scope="colgroup"
            colSpan={variant.span}
            className="py-1.5 text-left text-xs font-semibold text-muted-foreground"
          >
            <span className="sticky left-0 inline-block px-4">{label}</span>
          </th>
        </tr>
      ))}
    </>
  );
}

export function SlotBadge({ spot }: { spot: LineupFieldSpot }) {
  const interchange = spot.slot === 'INTERCHANGE';
  return (
    <span
      title={spot.label}
      className={`inline-flex h-7 w-12 items-center justify-center rounded text-[0.75rem] font-bold ${
        interchange
          ? 'border border-border text-foreground'
          : 'bg-brand-bar text-brand-bar-foreground'
      }`}
    >
      {interchange ? 'INT' : spot.slot}
    </span>
  );
}

export function PlayerCell({
  player,
  locked,
  outOfPosition = null,
}: {
  player: SquadPlayer;
  locked: boolean;
  /** The slot this player is in but is not listed for. */
  outOfPosition?: string | null;
}) {
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <span className="flex min-w-0 flex-col">
        <span className="flex min-w-0 items-center gap-1.5">
          <Link
            href={`/players/${encodeURIComponent(player.playerId)}`}
            className="truncate font-semibold text-foreground hover:underline focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-bar"
          >
            {player.name}
          </Link>
          {locked ? (
            <Lock aria-label="Locked" className="size-3 shrink-0 text-muted-foreground" />
          ) : null}
          {player.bye ? <Tag tone="warn" label="BYE" title="Club has a bye this round" /> : null}
          {player.injury ? (
            <Tag
              tone={player.injury.blocksSelection ? 'bad' : 'warn'}
              label="INJ"
              title={player.injury.label}
            />
          ) : null}
          {outOfPosition ? (
            <Tag
              tone="bad"
              label="OUT OF POS"
              title={`Listed ${player.position || 'without a position'}, can't play ${outOfPosition}`}
            />
          ) : null}
        </span>
        {/* The club is its 13px square and abbreviation, never a logo or a jumper (style guide,
            "Club colours"; owner 2026-11-21). */}
        <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
          {player.position ? <span>{player.position}</span> : null}
          {player.position && player.club ? <span aria-hidden="true">·</span> : null}
          {player.club ? <ClubSquare club={player.club} /> : null}
        </span>
        {/* Phones have no opponent column: the fixture (and a No Losers club record) gets its own
            line so it wraps instead of being cut off at 375 px (issue 1296, NFR-8). */}
        <span className="text-xs text-muted-foreground sm:hidden">
          <OpponentText player={player} locked={locked} />
        </span>
      </span>
    </span>
  );
}

export function Tag({
  tone,
  label,
  title,
}: {
  tone: 'warn' | 'bad';
  label: string;
  title: string;
}) {
  return (
    <span
      title={title}
      className={`shrink-0 rounded-sm px-1 text-[0.6875rem] font-bold leading-4 ${
        tone === 'bad'
          ? 'bg-destructive text-destructive-foreground'
          : 'bg-warning text-warning-foreground ring-1 ring-inset ring-warning-text'
      }`}
    >
      {label}
      <span className="sr-only">: {title}</span>
    </span>
  );
}

export function ClubRecordText({ record }: { record: ClubRecord }) {
  return (
    <>
      <span aria-hidden="true">{formatClubRecord(record)}</span>
      <span className="sr-only">{clubRecordSrText(record)}</span>
    </>
  );
}

export function OpponentText({ player, locked }: { player: SquadPlayer; locked: boolean }) {
  const record = player.clubRecord ? (
    <>
      {' · '}
      <ClubRecordText record={player.clubRecord} />
    </>
  ) : null;
  if (player.bye) return <>Bye{record}</>;
  const opponent = player.opponent ? getTeamAbbreviation(player.opponent) : null;
  const when = locked ? 'Locked' : formatGameTime(player.gameStartsAt);
  if (!opponent && !when) return <>Fixture TBC{record}</>;
  return (
    <>
      {opponent ? `${player.isHome === false ? '@' : 'v'} ${opponent}` : ''}
      {opponent && when ? ' · ' : ''}
      {when ?? ''}
      {record}
    </>
  );
}

export function OpponentCell({ player, locked }: { player: SquadPlayer; locked: boolean }) {
  if (player.bye) {
    return <span className="text-xs font-bold text-warning-text">BYE</span>;
  }
  const opponent = player.opponent ? getTeamAbbreviation(player.opponent) : null;
  const when = formatGameTime(player.gameStartsAt);
  if (!opponent && !when) return <span className="text-xs text-muted-foreground">TBC</span>;
  return (
    <span className="flex flex-col text-xs leading-tight">
      <span className="font-semibold text-foreground">
        {opponent ? `${player.isHome === false ? '@' : 'v'} ${opponent}` : '—'}
      </span>
      <span className="text-muted-foreground">{locked ? 'Locked' : (when ?? 'Time TBC')}</span>
      {player.clubRecord ? (
        <span className="text-muted-foreground">
          <ClubRecordText record={player.clubRecord} />
        </span>
      ) : null}
    </span>
  );
}

export function ActionButton({
  label,
  ariaLabel,
  onClick,
  tone = 'default',
}: {
  label: string;
  ariaLabel: string;
  onClick: () => void;
  tone?: 'default' | 'target';
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      className={buttonStyles({
        variant: tone === 'target' ? 'primary' : 'outline',
        size: 'sm',
        className: 'min-w-16',
      })}
    >
      {label}
    </button>
  );
}

export function MatchupStrip({ data, leagueId }: { data: MyTeamData; leagueId: string }) {
  const team = data.team;
  const opponent = data.opponentTeam;
  if (!team) return null;
  return (
    <div className="flex flex-col gap-3 border-b border-border px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-center gap-3">
        <TeamMark teamName={team.teamName} logoUrl={team.logoUrl} />
        <div className="min-w-0">
          <p className="truncate font-display text-lg font-bold leading-tight text-foreground">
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
            <p className="truncate font-semibold text-foreground">{opponent.teamName}</p>
            <p className="text-xs text-muted-foreground">
              {describeRecord(opponent) ?? 'No results yet'}
            </p>
          </div>
          <TeamMark teamName={opponent.teamName} logoUrl={opponent.logoUrl} />
          <Link
            href={`/leagues/${encodeURIComponent(leagueId)}?tab=matchups`}
            className="inline-flex min-h-11 shrink-0 items-center gap-0.5 rounded-md px-2 text-sm font-semibold text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-bar"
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
  unfillableSlots,
  onGoToRound,
  timeZone,
}: {
  data: MyTeamData;
  summary: ReturnType<typeof summarizeLineup>;
  selectedIds: ReadonlySet<string>;
  editable: boolean;
  saveState: SaveState;
  dirty: boolean;
  outOfPosition: number;
  canFill: boolean;
  unfillableSlots: readonly string[];
  firstEditableRound: number | null;
  onFill: () => void;
  onGoToRound: (round: number) => void;
  timeZone?: string;
}) {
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

  const saveText = dirty
    ? 'Changes not confirmed'
    : saveState.kind === 'saved'
      ? `Confirmed ${saveState.at.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' })}`
      : data.savedRound
        ? 'Confirmed'
        : null;

  const notes: string[] = [];
  if (lockState === 'TIMING_UNAVAILABLE') {
    notes.push(
      "Official AFL match times aren't available right now, so we can't tell which players have started. Changes are paused until they're back."
    );
  }
  if (!data.savedRound && data.defaultSource === 'CARRIED') {
    notes.push(
      `Default: your Round ${data.carriedFromRound ?? data.requestedRound - 1} team, gaps filled by position. Used automatically unless you change it.`
    );
  } else if (!data.savedRound && data.defaultSource === 'AUTO') {
    notes.push(
      'Default: picked by position from your fit players. Used automatically unless you change it.'
    );
  }
  if (unfillableSlots.length > 0) {
    notes.push(`No one fit in your squad can play ${unfillableSlots.join(' or ')}.`);
  }
  if (data.setupRequired) {
    notes.push(
      data.canManageCompetition
        ? 'Publish the competition in League Settings to add opponents, dates and lock times.'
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
        <div className="flex items-center gap-3">
          {saveText ? (
            <p
              role="status"
              className={`text-xs ${dirty ? 'font-semibold text-warning-text' : 'text-muted-foreground'}`}
            >
              {saveText}
            </p>
          ) : null}
          {editable && canFill ? (
            <button type="button" onClick={onFill} className={buttonStyles({ variant: 'primary' })}>
              Fill empty spots
            </button>
          ) : null}
          {!editable &&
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
        </p>
      ) : null}
    </>
  );
}

export function StatusDot({ tone, label }: { tone: 'good' | 'warn' | 'neutral'; label: string }) {
  const dot =
    tone === 'good' ? 'bg-success' : tone === 'warn' ? 'bg-warning-text' : 'bg-muted-foreground';
  return (
    <span className="inline-flex items-center gap-2 font-display text-lg font-bold text-foreground">
      <span aria-hidden="true" className={`size-2.5 rounded-full ${dot}`} />
      {label}
    </span>
  );
}
