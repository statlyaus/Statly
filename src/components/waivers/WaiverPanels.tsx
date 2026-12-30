'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, Clock, X, XCircle } from 'lucide-react';

import { clubRecordSrText, formatClubRecord } from '@/components/league/noLosers/noLosersDisplay';
import { EmptyState } from '@/components/ui/EmptyState';
import { SearchField } from '@/components/ui/SearchField';
import { StatlyZInfoPopover } from '@/components/ui/StatlyZInfoPopover';
import {
  alertStyles,
  badgeStyles,
  buttonStyles,
  chipStyles,
  fieldLabelStyles,
  fieldStyles,
  textLinkStyles,
} from '@/components/ui/controlStyles';
import { useIsPhone } from '@/hooks/useIsPhone';
import { ordinal } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import { formatLeagueTime } from '@/lib/leagueTime';
import { getTeamAbbreviation } from '@/lib/teamLogos';
import type { FreeAgentAvailability } from '@/lib/waivers/freeAgentOrder';
import { FANTASY_CATEGORIES, type FantasyCategoryKey } from '@/types/fantasyCategories';
import {
  claimStatusLabel,
  getClaimStatusTone,
  type ActivityFeedItem,
  type WaiverClaim,
  type WaiverClaimStatus,
  type WaiverNoLosersClub,
  type WaiverSortKey,
  type WaiverTeamCategoryProfile,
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
  return <Clock className="h-5 w-5 text-muted-foreground" aria-hidden="true" />;
}

export function WaiverOverview({ isFaab = false }: { isFaab?: boolean }): React.JSX.Element {
  const [dismissed, setDismissed] = useState(false);

  if (dismissed) {
    return <></>;
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border border-border bg-card px-4 py-3 text-sm text-muted-foreground max-md:hidden">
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
  availabilityFilter = 'ALL',
  minGames = 0,
  sortBy,
  availablePositions,
  visibleCategories = [],
  focusCategories = [],
  weakCategories = [],
  teamCategoryProfile,
  isTargetingWeakCategories = false,
  filteredCount,
  totalCount,
  loading,
  onSearchChange,
  onPositionFilterChange,
  onAvailabilityFilterChange,
  onMinGamesChange,
  onSortChange,
  onToggleFocusCategory,
  onToggleWeakCategories,
  onClearFocusCategories,
}: {
  searchTerm: string;
  positionFilter: string;
  availabilityFilter?: FreeAgentAvailability;
  minGames?: number;
  sortBy: WaiverSortKey;
  availablePositions: string[];
  visibleCategories?: readonly FantasyCategoryKey[];
  focusCategories?: readonly FantasyCategoryKey[];
  weakCategories?: readonly FantasyCategoryKey[];
  teamCategoryProfile?: WaiverTeamCategoryProfile | null;
  isTargetingWeakCategories?: boolean;
  filteredCount: number;
  /** Null while the list for this search, position and order has not arrived. */
  totalCount: number | null;
  loading: boolean;
  onSearchChange: (value: string) => void;
  onPositionFilterChange: (value: string) => void;
  onAvailabilityFilterChange?: (value: FreeAgentAvailability) => void;
  onMinGamesChange?: (value: number) => void;
  onSortChange: (value: WaiverSortKey) => void;
  onToggleFocusCategory?: (category: FantasyCategoryKey) => void;
  onToggleWeakCategories?: () => void;
  onClearFocusCategories?: () => void;
}): React.JSX.Element {
  // Half a phone has no room for "Sort by" twice; the label above already says it.
  const isPhone = useIsPhone();
  const weakSummary =
    teamCategoryProfile && weakCategories.length > 0
      ? weakCategories
          .map((key) => {
            const standing = teamCategoryProfile.categories.find((cat) => cat.key === key);
            if (!standing) return FANTASY_CATEGORIES[key]?.label ?? key;
            return `${standing.label} (${ordinal(standing.rank)} of ${teamCategoryProfile.teamCount})`;
          })
          .join(', ')
      : null;

  return (
    <div className="border-b border-border bg-muted/50 px-4 py-4 max-md:px-3 max-md:py-3 md:px-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-[minmax(0,1fr)_10rem_9.5rem_7.5rem_12.5rem] xl:items-end">
        <div className="col-span-2 md:col-span-4 xl:col-span-1">
          <label htmlFor="waiver-player-search" className={fieldLabelStyles}>
            Search players
          </label>
          <SearchField
            id="waiver-player-search"
            value={searchTerm}
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder={
              isPhone ? 'Name, position or club' : 'Search players by name, position, or club...'
            }
          />
        </div>

        <div>
          <label htmlFor="waiver-position-filter" className={fieldLabelStyles}>
            Position
          </label>
          <select
            id="waiver-position-filter"
            value={positionFilter}
            onChange={(event) => onPositionFilterChange(event.target.value)}
            className={cn(fieldStyles(), 'mt-1 block max-md:px-2')}
          >
            {availablePositions.map((position) => (
              <option key={position} value={position}>
                {position === 'ALL'
                  ? 'All positions'
                  : position === 'DPP'
                    ? 'Dual-position (DPP)'
                    : position}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="waiver-availability-filter" className={fieldLabelStyles}>
            Availability
          </label>
          <select
            id="waiver-availability-filter"
            value={availabilityFilter}
            onChange={(event) =>
              onAvailabilityFilterChange?.(event.target.value as FreeAgentAvailability)
            }
            className={cn(fieldStyles(), 'mt-1 block max-md:px-2')}
          >
            <option value="ALL">All available</option>
            <option value="FREE_AGENT">Free agents</option>
            <option value="WAIVERS">On waivers</option>
          </select>
        </div>

        <div>
          <label htmlFor="waiver-min-games-filter" className={fieldLabelStyles}>
            Minimum games
          </label>
          <select
            id="waiver-min-games-filter"
            value={String(minGames)}
            onChange={(event) => onMinGamesChange?.(Number.parseInt(event.target.value, 10) || 0)}
            className={cn(fieldStyles(), 'mt-1 block max-md:px-2')}
          >
            <option value="0">Any</option>
            <option value="3">3+</option>
            <option value="5">5+</option>
          </select>
        </div>

        <div className="max-md:col-span-2">
          <label htmlFor="waiver-sort-by" className={fieldLabelStyles}>
            Sort by
          </label>
          <select
            id="waiver-sort-by"
            value={sortBy}
            onChange={(event) => onSortChange(event.target.value as WaiverSortKey)}
            className={cn(fieldStyles(), 'mt-1 block max-md:px-2')}
          >
            <option value="statlyZ">{isPhone ? 'Statly Z' : 'Sort by Statly Z'}</option>
            {focusCategories.length > 0 ? (
              <option value="needFit">{isPhone ? 'Fit Z' : 'Sort by Fit Z'}</option>
            ) : null}
            <option value="games">{isPhone ? 'Games played' : 'Sort by games played'}</option>
            <option value="rosteredPct">{isPhone ? '% rostered' : 'Sort by % rostered'}</option>
            <option value="name">{isPhone ? 'Name' : 'Sort by name'}</option>
            <option value="position">{isPhone ? 'Position' : 'Sort by position'}</option>
            <option value="club">{isPhone ? 'Club' : 'Sort by club'}</option>
            {visibleCategories.map((category) => {
              const label = FANTASY_CATEGORIES[category].label;
              return (
                <option key={category} value={`category:${category}`}>
                  {isPhone ? label : `Sort by ${label.toLowerCase()}`}
                </option>
              );
            })}
          </select>
        </div>
      </div>

      {visibleCategories.length > 1 && onToggleFocusCategory ? (
        <div className="mt-3 border-t border-border pt-3">
          <div
            className="flex flex-wrap items-center gap-2"
            role="group"
            aria-label="Category focus"
          >
            <span className="text-xs font-semibold text-foreground">Category focus</span>
            {weakCategories.length > 0 && onToggleWeakCategories ? (
              <button
                type="button"
                aria-pressed={isTargetingWeakCategories}
                onClick={onToggleWeakCategories}
                className={cn(
                  chipStyles({ picked: isTargetingWeakCategories, tone: 'ink' }),
                  'px-3 text-xs'
                )}
              >
                Target my weak categories
              </button>
            ) : null}
            {visibleCategories.map((category) => {
              const cat = FANTASY_CATEGORIES[category];
              const chipText = cat.abbrev ?? cat.shortLabel ?? cat.label;
              const isFocused = focusCategories.includes(category);
              return (
                <button
                  key={category}
                  type="button"
                  aria-pressed={isFocused}
                  onClick={() => onToggleFocusCategory(category)}
                  aria-label={`${chipText}, ${cat.label}`}
                  className={cn(chipStyles({ picked: isFocused, tone: 'ink' }), 'px-3 text-xs')}
                >
                  {chipText}
                </button>
              );
            })}
            {focusCategories.length > 0 && onClearFocusCategories ? (
              <button
                type="button"
                onClick={onClearFocusCategories}
                className={buttonStyles({ variant: 'ghost', size: 'sm' })}
              >
                Clear focus
              </button>
            ) : null}
          </div>
          {weakSummary && teamCategoryProfile ? (
            <p className="mt-2 text-xs text-muted-foreground">
              Weakest over {teamCategoryProfile.roundsPlayed} completed{' '}
              {teamCategoryProfile.roundsPlayed === 1 ? 'round' : 'rounds'}: {weakSummary}.
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="mt-3 flex items-center justify-between gap-2 max-md:-mb-2 max-md:mt-1">
        <div className="text-sm text-muted-foreground">
          {loading && filteredCount === 0
            ? 'Loading free agents…'
            : totalCount === null
              ? `Showing ${filteredCount} free agents so far`
              : `Showing ${filteredCount} of ${totalCount} free agents`}
        </div>
        {/* The table explains Statly Z in its header, which a phone does not show. */}
        <StatlyZInfoPopover className="-mr-3 md:hidden" />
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
      <button type="button" onClick={onRetry} className={buttonStyles({ size: 'sm' })}>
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

/** A player's name in the claim and activity lists, linked to the player's page. */
function PlayerNameLink({ id, name }: { id: string; name: string }): React.JSX.Element {
  return (
    <Link href={`/players/${encodeURIComponent(id)}`} className={textLinkStyles}>
      {name}
    </Link>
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
              <div className="flex items-start justify-between gap-3 max-md:flex-wrap">
                <div className="flex min-w-0 items-start gap-3 max-md:w-full">
                  <ClaimStatusIcon status={claim.status} />
                  <div className="min-w-0">
                    <div className="break-words text-sm font-semibold text-foreground">
                      Add <PlayerNameLink id={claim.playerId} name={claim.playerName} />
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
                    {claim.status === 'failed' && claim.reason ? (
                      <div className="mt-1 break-words text-xs text-foreground">
                        Not awarded: {claim.reason}
                      </div>
                    ) : null}
                  </div>
                </div>
                <div className="flex flex-shrink-0 items-center gap-2 max-md:pl-8">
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
                      className={buttonStyles({ size: 'xs', className: 'max-md:min-h-11' })}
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

function describeActivity(type: string): string {
  if (type === 'waiver-successful') return 'claimed';
  if (type === 'waiver-failed') return 'missed out on';
  return 'updated';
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
            const teamText = item.teamName || item.userId || 'Team';

            return (
              <li key={item.id} className="py-3 text-sm">
                <div className="font-medium text-foreground">
                  {teamText} {describeActivity(item.type)}{' '}
                  {item.playerId ? (
                    <PlayerNameLink id={item.playerId} name={item.playerName || item.playerId} />
                  ) : (
                    item.playerName || 'a player'
                  )}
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
