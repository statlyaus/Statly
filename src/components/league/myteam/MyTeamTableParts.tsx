'use client';

import { Lock } from 'lucide-react';
import Link from 'next/link';

import {
  clubRecordSrText,
  formatClubRecord,
  type ClubRecord,
} from '@/components/league/noLosers/noLosersDisplay';
import { ClubSquare } from '@/components/ui/ClubSquare';
import { buttonStyles, focusOutline, textLinkStyles } from '@/components/ui/controlStyles';
import { getTeamAbbreviation } from '@/lib/teamLogos';
import { cn } from '@/lib/utils';

import type { LineupFieldSpot } from '../matchups/lineupBuilderTypes';
import { useVisitorZone } from '@/components/aflFixture/fixtureTime';
import { formatGameTime, type SquadPlayer } from './myTeamHelpers';

export function GroupRow({
  label,
  statCount,
}: {
  label: string;
  statCount: number;
}): React.JSX.Element {
  // One row per breakpoint, each spanning exactly the visible columns (the opponent column
  // appears from 108rem), so the fixed table layout gains no phantom columns.
  const variants = [
    { className: 'bg-muted min-[108rem]:hidden', span: 3 + statCount },
    { className: 'hidden bg-muted min-[108rem]:table-row', span: 4 + statCount },
  ];
  return (
    <>
      {variants.map((variant) => (
        <tr key={variant.className} className={variant.className}>
          <th
            scope="rowgroup"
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

export function SlotBadge({ spot }: { spot: LineupFieldSpot }): React.JSX.Element {
  const interchange = spot.slot === 'INTERCHANGE';
  return (
    <span
      title={spot.label}
      className={`inline-flex h-7 w-12 items-center justify-center rounded text-[0.75rem] font-bold ${
        interchange ? 'border border-border text-foreground' : 'bg-foreground text-background'
      }`}
    >
      {interchange ? spot.label : spot.slot}
    </span>
  );
}

export function PlayerCell({
  player,
  locked,
  outOfPosition = null,
  autosubTag = null,
}: {
  player: SquadPlayer;
  locked: boolean;
  /** The slot this player is in but is not listed for. */
  outOfPosition?: string | null;
  /** Persisted autosub badge for a replacement or subbed-off starter. */
  autosubTag?: { tone: 'warn' | 'bad'; label: string; title: string } | null;
}): React.JSX.Element {
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <span className="flex min-w-0 flex-col">
        <span className="flex min-w-0 items-center gap-1.5 max-md:flex-wrap max-md:gap-y-0">
          <Link
            href={`/players/${encodeURIComponent(player.playerId)}`}
            // The phone padding reaches over the position line below, a full-size target in the same
            // row height.
            className={`truncate rounded-cut font-semibold text-foreground hover:underline max-md:relative max-md:-mb-[1.125rem] max-md:-mt-1.5 max-md:whitespace-normal max-md:break-words max-md:pb-[1.125rem] max-md:pt-1.5 ${focusOutline}`}
          >
            {player.name}
          </Link>
          {locked ? (
            <Lock aria-label="Locked" className="size-3 shrink-0 text-muted-foreground" />
          ) : null}
          {player.departed ? (
            <Tag
              tone="warn"
              label="Left squad"
              title="He was locked in when he left the team, so he keeps this spot for the round"
            />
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
          {autosubTag ? (
            <Tag tone={autosubTag.tone} label={autosubTag.label} title={autosubTag.title} />
          ) : null}
        </span>
        {/* The club is its 13px square and abbreviation, never a logo or a jumper (style guide,
            "Club colours"; owner 2026-11-21). */}
        <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
          {player.position ? <span>{player.position}</span> : null}
          {player.position && player.club ? <span aria-hidden="true">·</span> : null}
          {player.club ? <ClubSquare club={player.club} /> : null}
        </span>
        {/* A phone has no hover, so the injury is written out. The tag already reads it aloud. */}
        {player.injury ? (
          <span aria-hidden="true" className="break-words text-xs text-muted-foreground">
            {player.injury.label}
          </span>
        ) : null}
        {/* Below 108rem there is no opponent column: the fixture (and a No Losers club record) gets its own
            line so it wraps instead of being cut off at 375 px (issue 1296, NFR-8). */}
        <span className="text-xs text-muted-foreground min-[108rem]:hidden">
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
}): React.JSX.Element {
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

export function ClubRecordText({ record }: { record: ClubRecord }): React.JSX.Element {
  return (
    <>
      <span aria-hidden="true">{formatClubRecord(record)}</span>
      <span className="sr-only">{clubRecordSrText(record)}</span>
    </>
  );
}

export function OpponentText({
  player,
  locked,
}: {
  player: SquadPlayer;
  locked: boolean;
}): React.JSX.Element {
  const timeZone = useVisitorZone();
  const record = player.clubRecord ? (
    <>
      {' · '}
      <ClubRecordText record={player.clubRecord} />
    </>
  ) : null;
  if (player.bye) return <>Bye{record}</>;
  const opponent = player.opponent ? getTeamAbbreviation(player.opponent) : null;
  const when = locked ? 'Locked' : formatGameTime(player.gameStartsAt, timeZone);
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

export function OpponentCell({
  player,
  locked,
}: {
  player: SquadPlayer;
  locked: boolean;
}): React.JSX.Element {
  const timeZone = useVisitorZone();
  if (player.bye) {
    return <span className="text-xs font-bold text-warning-text">BYE</span>;
  }
  const opponent = player.opponent ? getTeamAbbreviation(player.opponent) : null;
  const when = formatGameTime(player.gameStartsAt, timeZone);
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

/** Free agents who can play a spot nobody in the squad can. */
export function FindPlayerLink({
  leagueId,
  slot,
}: {
  leagueId: string;
  slot: string;
}): React.JSX.Element {
  return (
    <Link
      href={`/leagues/${encodeURIComponent(leagueId)}?tab=waivers&position=${encodeURIComponent(slot)}`}
      className={cn(textLinkStyles, 'inline-flex min-h-11 items-center decoration-current')}
    >
      Find a {slot}
    </Link>
  );
}

/** Opens a new trade with this player already asked for. */
export function TradeLink({
  leagueId,
  ownerMemberId,
  player,
}: {
  leagueId: string;
  ownerMemberId: string;
  player: SquadPlayer;
}): React.JSX.Element {
  const query = new URLSearchParams({ playerId: player.playerId, ownerMemberId });
  return (
    <Link
      href={`/leagues/${encodeURIComponent(leagueId)}/trades?${query.toString()}`}
      aria-label={`Trade for ${player.name}`}
      className={buttonStyles({ variant: 'outline', size: 'sm', className: 'min-w-[4.25rem]' })}
    >
      Trade
    </Link>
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
  onClick: React.MouseEventHandler<HTMLButtonElement>;
  tone?: 'default' | 'target';
}): React.JSX.Element {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      className={buttonStyles({
        variant: tone === 'target' ? 'primary' : 'outline',
        size: 'sm',
        className: 'min-w-[4.25rem]',
      })}
    >
      {label}
    </button>
  );
}
