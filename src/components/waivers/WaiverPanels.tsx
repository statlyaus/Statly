'use client';

import React from 'react';
import { CheckCircle2, Clock, AlertTriangle, XCircle } from 'lucide-react';

import { clubRecordSrText, formatClubRecord } from '@/components/league/noLosers/noLosersDisplay';
import { buttonStyles } from '@/components/ui/controlStyles';
import { SearchClearButton } from '@/components/ui/SearchClearButton';
import { formatLeagueTime } from '@/lib/leagueTime';
import { getTeamAbbreviation } from '@/lib/teamLogos';
import {
  claimStatusLabel,
  getClaimStatusClass,
  type ActivityFeedItem,
  type WaiverClaim,
  type WaiverClaimStatus,
  type WaiverNoLosersClub,
  type WaiverSortKey,
} from './waiverHelpers';

/** BR-42: "Rd 5 v HAW · 8-3-0", facts only. */
export function NoLosersClubLine({ club }: { club: WaiverNoLosersClub }) {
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
  if (status === 'failed') {
    return <XCircle className="h-5 w-5 text-destructive-text" aria-hidden="true" />;
  }
  if (status === 'outbid') {
    return <AlertTriangle className="h-5 w-5 text-muted-foreground" aria-hidden="true" />;
  }
  return <Clock className="h-5 w-5 text-muted-foreground" aria-hidden="true" />;
}

export function WaiverOverview(): React.JSX.Element {
  const titleId = React.useId();
  return (
    <section
      className="border border-border bg-card p-4 text-card-foreground"
      aria-labelledby={titleId}
    >
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.4fr)_repeat(3,minmax(0,1fr))]">
        <div>
          <h1 id={titleId} className="text-xl font-semibold text-foreground">
            Waivers overview
          </h1>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Players who are not on a league roster are available through the waiver wire. Add from
            this free-agent table, and drop a rostered player when your roster would exceed the
            league maximum.
          </p>
        </div>
        <div>
          <h2 className="text-sm font-semibold text-foreground">Standard waivers</h2>
          <p className="mt-2 text-xs leading-5 text-muted-foreground">
            Unsigned players go on waivers after the draft, weekly play, or roster drops. Claims
            process by waiver order, then unclaimed players become free agents.
          </p>
        </div>
        <div>
          <h2 className="text-sm font-semibold text-foreground">Salary cap continuous</h2>
          <p className="mt-2 text-xs leading-5 text-muted-foreground">
            Teams bid from a budget. Claims process in batches; the highest offer wins, with waiver
            priority used as the tiebreaker.
          </p>
        </div>
        <div>
          <h2 className="text-sm font-semibold text-foreground">No waivers</h2>
          <p className="mt-2 text-xs leading-5 text-muted-foreground">
            Free agents are immediately available. Most leagues use waivers so every manager has a
            fair claim window.
          </p>
        </div>
      </div>
    </section>
  );
}

export function WaiverToolbar({
  searchTerm,
  positionFilter,
  sortBy,
  availablePositions,
  filteredCount,
  totalCount,
  onSearchChange,
  onPositionFilterChange,
  onSortChange,
}: {
  searchTerm: string;
  positionFilter: string;
  sortBy: WaiverSortKey;
  availablePositions: string[];
  filteredCount: number;
  totalCount: number;
  onSearchChange: (value: string) => void;
  onPositionFilterChange: (value: string) => void;
  onSortChange: (value: WaiverSortKey) => void;
}): React.JSX.Element {
  const searchInputRef = React.useRef<HTMLInputElement>(null);
  return (
    <div className="border-b border-border bg-muted/50 px-4 py-4 sm:px-5">
      <div className="flex flex-col gap-4 xl:flex-row">
        <div className="flex-1">
          <label htmlFor="waiver-player-search" className="sr-only">
            Search waiver players
          </label>
          <div className="relative">
            <input
              ref={searchInputRef}
              id="waiver-player-search"
              type="search"
              enterKeyHint="search"
              value={searchTerm}
              onChange={(event) => onSearchChange(event.target.value)}
              placeholder="Search players by name, position, or club..."
              className={`block w-full rounded-md border border-input bg-background py-2.5 pl-3 ${searchTerm ? 'pr-11' : 'pr-3'} text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring [&::-webkit-search-cancel-button]:appearance-none`}
            />
            {searchTerm ? (
              <SearchClearButton
                onClear={() => {
                  onSearchChange('');
                  searchInputRef.current?.focus();
                }}
              />
            ) : null}
          </div>
        </div>

        <div className="xl:w-48">
          <label htmlFor="waiver-position-filter" className="sr-only">
            Filter waiver players by position
          </label>
          <select
            id="waiver-position-filter"
            value={positionFilter}
            onChange={(event) => onPositionFilterChange(event.target.value)}
            className="block w-full rounded-md border border-input bg-background px-3 py-2.5 text-foreground focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring"
          >
            {availablePositions.map((position) => (
              <option key={position} value={position}>
                {position === 'ALL' ? 'All Positions' : position}
              </option>
            ))}
          </select>
        </div>

        <div className="xl:w-48">
          <label htmlFor="waiver-sort-by" className="sr-only">
            Sort waiver players
          </label>
          <select
            id="waiver-sort-by"
            value={sortBy}
            onChange={(event) => onSortChange(event.target.value as WaiverSortKey)}
            className="block w-full rounded-md border border-input bg-background px-3 py-2.5 text-foreground focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring"
          >
            <option value="statlyZ">Sort by Statly Z</option>
            <option value="name">Sort by Name</option>
            <option value="position">Sort by Position</option>
            <option value="club">Sort by Club</option>
          </select>
        </div>
      </div>

      <div className="mt-3 text-sm text-muted-foreground">
        Showing {filteredCount} of {totalCount} free agents
      </div>
    </div>
  );
}

export function EmptyWaiverTable(): React.JSX.Element {
  return (
    <div className="flex min-h-80 flex-col items-center justify-center border border-border bg-card px-6 py-12 text-center text-card-foreground">
      <Clock className="mb-3 h-10 w-10 text-muted-foreground" aria-hidden="true" />
      <h2 className="text-lg font-semibold text-foreground">No free agents available</h2>
      <p className="mt-2 max-w-md text-sm leading-6 text-muted-foreground">
        Every player is currently rostered or the waiver pool has not loaded yet.
      </p>
    </div>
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
          <h2 id={titleId} className="text-base font-semibold text-foreground">
            My claims
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">Pending and processed waiver claims.</p>
        </div>
        <span className="rounded-md border border-border bg-muted px-2 py-1 text-xs font-medium text-muted-foreground">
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
                    <div className="truncate text-sm font-semibold text-foreground">
                      Add {claim.playerName}
                    </div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      {claim.playerPosition || 'Position pending'} -{' '}
                      {claim.playerTeam || 'Club pending'}
                      {claim.dropPlayerName ? ` - drop ${claim.dropPlayerName}` : ''}
                    </div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      Submitted {formatLeagueTime(claim.submittedAt, timeZone)}
                    </div>
                  </div>
                </div>
                <div className="flex flex-shrink-0 items-center gap-2">
                  <span
                    className={`rounded-md border px-2 py-1 text-xs font-medium ${getClaimStatusClass(
                      claim.status
                    )}`}
                  >
                    {claimStatusLabel(claim.status)}
                  </span>
                  {claim.status === 'pending' && onCancelClaim && (
                    <button
                      type="button"
                      onClick={() => onCancelClaim(claim.id)}
                      className={buttonStyles({ size: 'xs', className: 'max-sm:min-h-11' })}
                    >
                      Cancel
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
      <h2 id={titleId} className="text-base font-semibold text-foreground">
        League activity
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">Recent waiver submissions and outcomes.</p>

      {activityItems.length === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground">No recent activity.</p>
      ) : (
        <ul className="mt-4 divide-y divide-border">
          {activityItems.slice(0, 8).map((item) => {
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
