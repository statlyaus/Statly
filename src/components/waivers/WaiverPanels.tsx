'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, Clock, AlertTriangle, X, XCircle } from 'lucide-react';

import { clubRecordSrText, formatClubRecord } from '@/components/league/noLosers/noLosersDisplay';
import { EmptyState } from '@/components/ui/EmptyState';
import { SearchField } from '@/components/ui/SearchField';
import {
  alertStyles,
  badgeStyles,
  buttonStyles,
  fieldLabelStyles,
  fieldStyles,
  textLinkStyles,
} from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';
import { formatLeagueTime } from '@/lib/leagueTime';
import { getTeamAbbreviation } from '@/lib/teamLogos';
import {
  claimStatusLabel,
  getClaimStatusTone,
  type ActivityFeedItem,
  type WaiverClaim,
  type WaiverClaimStatus,
  type WaiverNoLosersClub,
  type WaiverSortKey,
} from './waiverHelpers';

/** BR-42: "Rd 5 v HAW · 8-3-0", facts only. */
export function NoLosersClubLine({ club }: { club: WaiverNoLosersClub }): React.JSX.Element {
  const next = club.next;
  const away = next?.isHome === false;
  const game = !next
    ? null
    : next.bye
      ? `Rd ${next.aflRound} bye`
      : next.opponent
        ? `Rd ${next.aflRound} ${away ? '@' : 'v'} ${getTeamAbbreviation(next.opponent)}`
        : null;
  const gameSr = !next
    ? ''
    : next.bye
      ? `Round ${next.aflRound}: bye. `
      : next.opponent
        ? `Round ${next.aflRound}: ${away ? 'away to' : 'home to'} ${next.opponent}. `
        : '';
  return (
    <span className="basis-full text-xs text-muted-foreground">
      <span aria-hidden="true">
        {game ? `${game} · ` : ''}
        {formatClubRecord(club.record)}
      </span>
      <span className="sr-only">
        {gameSr}
        {clubRecordSrText(club.record)}
      </span>
    </span>
  );
}

export function ClaimStatusIcon({ status }: { status: WaiverClaimStatus }): React.JSX.Element {
  if (status === 'successful') {
    return <CheckCircle2 className="h-5 w-5 text-success" aria-hidden="true" />;
  }
  if (status === 'cancelled') {
    return <X className="h-5 w-5 text-muted-foreground" aria-hidden="true" />;
  }
  if (status === 'failed') {
    return <XCircle className="h-5 w-5 text-destructive-text" aria-hidden="true" />;
  }
  if (status === 'outbid') {
    return <AlertTriangle className="h-5 w-5 text-muted-foreground" aria-hidden="true" />;
  }
  return <Clock className="h-5 w-5 text-muted-foreground" aria-hidden="true" />;
}

export function WaiverOverview({ isFaab = false }: { isFaab?: boolean }): React.JSX.Element {
  const [dismissed, setDismissed] = useState(false);

  if (dismissed) {
    return <></>;
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border border-border bg-card px-4 py-3 text-sm text-muted-foreground">
      <p className="min-w-0 flex-1">
        {isFaab
          ? 'FAAB bidding league: place a private bid on available players. The highest bid wins when waivers run, with waiver priority as tiebreaker.'
          : 'Rolling priority league: claims process in waiver priority order, and winning a claim moves you to the back.'}{' '}
        <Link href="/help#waivers" className={`${textLinkStyles} whitespace-nowrap`}>
          How waivers work
        </Link>
      </p>
      <button
        type="button"
        onClick={() => setDismissed(true)}
        aria-label="Hide waiver note"
        className={buttonStyles({ variant: 'ghost', size: 'xs', className: 'shrink-0' })}
      >
        <X className="size-4" aria-hidden="true" />
        <span className="sr-only">Hide</span>
      </button>
    </div>
  );
}

export function WaiverToolbar({
  searchTerm,
  positionFilter,
  sortBy,
  availablePositions,
  filteredCount,
  totalCount,
  loading,
  onSearchChange,
  onPositionFilterChange,
  onSortChange,
}: {
  searchTerm: string;
  positionFilter: string;
  sortBy: WaiverSortKey;
  availablePositions: string[];
  filteredCount: number;
  /** Null while the list for this search, position and order has not arrived. */
  totalCount: number | null;
  loading: boolean;
  onSearchChange: (value: string) => void;
  onPositionFilterChange: (value: string) => void;
  onSortChange: (value: WaiverSortKey) => void;
}): React.JSX.Element {
  return (
    <div className="border-b border-border bg-muted/50 px-4 py-4 sm:px-5">
      <div className="flex flex-col gap-4 xl:flex-row xl:items-end">
        <div className="flex-1">
          <label htmlFor="waiver-player-search" className={fieldLabelStyles}>
            Search players
          </label>
          <SearchField
            id="waiver-player-search"
            value={searchTerm}
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder="Search players by name, position, or club..."
          />
        </div>

        <div className="xl:w-48">
          <label htmlFor="waiver-position-filter" className={fieldLabelStyles}>
            Position
          </label>
          <select
            id="waiver-position-filter"
            value={positionFilter}
            onChange={(event) => onPositionFilterChange(event.target.value)}
            className={cn(fieldStyles(), 'mt-1 block')}
          >
            {availablePositions.map((position) => (
              <option key={position} value={position}>
                {position === 'ALL' ? 'All positions' : position}
              </option>
            ))}
          </select>
        </div>

        <div className="xl:w-48">
          <label htmlFor="waiver-sort-by" className={fieldLabelStyles}>
            Sort by
          </label>
          <select
            id="waiver-sort-by"
            value={sortBy}
            onChange={(event) => onSortChange(event.target.value as WaiverSortKey)}
            className={cn(fieldStyles(), 'mt-1 block')}
          >
            <option value="statlyZ">Sort by Statly Z</option>
            <option value="name">Sort by name</option>
            <option value="position">Sort by position</option>
            <option value="club">Sort by club</option>
          </select>
        </div>
      </div>

      <div className="mt-3 text-sm text-muted-foreground">
        {loading && filteredCount === 0
          ? 'Loading free agents…'
          : totalCount === null
            ? `Showing ${filteredCount} free agents so far`
            : `Showing ${filteredCount} of ${totalCount} free agents`}
      </div>
    </div>
  );
}

/** The search never reached every free agent, so an empty or short list proves nothing. */
export function WaiverSearchFailure({ onRetry }: { onRetry?: () => void }): React.JSX.Element {
  return (
    <div
      role="alert"
      className={alertStyles({
        tone: 'error',
        className: 'm-4 flex flex-wrap items-center justify-between gap-3 p-3 text-sm',
      })}
    >
      <span>The list did not finish updating, so some free agents may be missing here.</span>
      <button
        type="button"
        onClick={onRetry}
        className={buttonStyles({ size: 'sm', className: 'max-sm:min-h-11' })}
      >
        Try again
      </button>
    </div>
  );
}

export function EmptyWaiverTable({
  hasActiveFilters = false,
  onClearFilters,
}: {
  hasActiveFilters?: boolean;
  onClearFilters?: () => void;
} = {}): React.JSX.Element {
  if (hasActiveFilters) {
    return (
      <EmptyState
        title="No free agents match your search"
        headingLevel={2}
        message="Try another search term or clear your active filters."
        action={
          onClearFilters ? (
            <button type="button" onClick={onClearFilters} className={buttonStyles({ size: 'sm' })}>
              Clear filters
            </button>
          ) : undefined
        }
        className="border border-border bg-card"
      />
    );
  }

  return (
    <EmptyState
      title="No free agents available"
      headingLevel={2}
      message="Every player is currently rostered or the waiver pool has not loaded yet."
      className="min-h-80 justify-center border border-border bg-card text-card-foreground"
    />
  );
}

export function MyClaimsPanel({
  claims,
  timeZone,
  onCancelClaim,
}: {
  claims: WaiverClaim[];
  timeZone?: string;
  onCancelClaim?: (id: string) => void;
}): React.JSX.Element {
  const titleId = React.useId();
  return (
    <section
      className="border border-border bg-card p-4 text-card-foreground"
      aria-labelledby={titleId}
    >
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 id={titleId} className="heading-card text-foreground">
            My claims
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">Pending and processed waiver claims.</p>
        </div>
        <span className={badgeStyles({ tone: 'neutral', size: 'sm', caps: false })}>
          {claims.length}
        </span>
      </div>

      {claims.length === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground">No active waiver claims.</p>
      ) : (
        <ul className="mt-4 divide-y divide-border">
          {claims.map((claim) => (
            <li key={claim.id} className="py-3">
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-3">
                  <ClaimStatusIcon status={claim.status} />
                  <div className="min-w-0">
                    <div className="break-words text-sm font-semibold text-foreground">
                      Add {claim.playerName}
                    </div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      {claim.playerPosition || 'Position pending'} -{' '}
                      {claim.playerTeam || 'Club pending'}
                      {typeof claim.bidAmount === 'number' ? ` - $${claim.bidAmount} bid` : ''}
                      {claim.dropPlayerName ? ` - drop ${claim.dropPlayerName}` : ''}
                    </div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      Submitted {formatLeagueTime(claim.submittedAt, timeZone)}
                    </div>
                    {claim.status === 'pending' && claim.settlesAt ? (
                      <div className="mt-1 text-xs text-muted-foreground">
                        Decision due {formatLeagueTime(claim.settlesAt, timeZone)}
                      </div>
                    ) : null}
                  </div>
                </div>
                <div className="flex flex-shrink-0 items-center gap-2">
                  <span
                    className={badgeStyles({
                      tone: getClaimStatusTone(claim.status),
                      size: 'sm',
                      caps: false,
                    })}
                  >
                    {claimStatusLabel(claim.status)}
                  </span>
                  {claim.status === 'pending' && onCancelClaim && (
                    <button
                      type="button"
                      onClick={() => onCancelClaim(claim.id)}
                      aria-label={`Cancel claim for ${claim.playerName}`}
                      className={buttonStyles({ size: 'xs', className: 'max-sm:min-h-11' })}
                    >
                      Cancel claim
                    </button>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function describeActivity(type: string, team: string, player: string): string {
  if (type === 'waiver-successful') return `${team} claimed ${player}`;
  if (type === 'waiver-failed') return `${team} missed out on ${player}`;
  return `${team} updated ${player}`;
}

export function ActivityPanel({
  activityItems,
  timeZone,
}: {
  activityItems: ActivityFeedItem[];
  timeZone?: string;
}): React.JSX.Element {
  const titleId = React.useId();
  return (
    <section
      className="border border-border bg-card p-4 text-card-foreground"
      aria-labelledby={titleId}
    >
      <h2 id={titleId} className="heading-card text-foreground">
        League activity
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Claims won and missed. Pending claims stay private.
      </p>

      {activityItems.length === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground">No recent activity.</p>
      ) : (
        <ul className="mt-4 divide-y divide-border">
          {activityItems.map((item) => {
            const playerText = item.playerName || item.playerId || 'a player';
            const teamText = item.teamName || item.userId || 'Team';

            return (
              <li key={item.id} className="py-3 text-sm">
                <div className="font-medium text-foreground">
                  {describeActivity(item.type, teamText, playerText)}
                </div>
                <div className="mt-1 text-xs text-muted-foreground">
                  {formatLeagueTime(item.timestamp, timeZone)}
                  {typeof item.bidAmount === 'number' ? ` - $${item.bidAmount}` : ''}
                  {item.dropPlayerName ? ` - drop ${item.dropPlayerName}` : ''}
                  {item.type === 'waiver-failed' && item.reason ? ` - ${item.reason}` : ''}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
