'use client';

import React from 'react';

import { disclosureSummary } from '@/components/ui/Disclosure';
import { EmptyState } from '@/components/ui/EmptyState';
import {
  buttonStyles,
  chipStyles,
  fieldLabelStyles,
  fieldStyles,
} from '@/components/ui/controlStyles';
import type { PlayerMovementFilter } from '@/lib/players/positionChange';
import type { ByeRoundFilter } from '@/lib/players/positionalVorp';
import { cn } from '@/lib/utils';
import { FANTASY_CATEGORIES, type FantasyCategoryKey } from '@/types/fantasyCategories';

import {
  formatSeasonChipSubtitle,
  formatSeasonOptionLabel,
  OWNERSHIP_OPTIONS,
  type OwnershipFilter,
  type ShortlistFilter,
  type StatDisplayBasis,
} from './playerResearchModel';

export type PlayerGridSortKey =
  | 'statlyZ'
  | 'vorp'
  | 'games'
  | 'tog'
  | 'yoy'
  | 'name'
  | 'position'
  | 'club'
  | 'adp'
  | 'adpDelta'
  | `category:${FantasyCategoryKey}`;

const STANDARD_POSITIONS = ['ALL', 'DEF', 'MID', 'RUC', 'FWD', 'DPP'] as const;
const MIN_GAMES_OPTIONS = [0, 5, 10, 15, 18] as const;
const DEFAULT_BYE_ROUNDS = [12, 13, 14, 15, 16] as const;

function positionOptionLabel(position: string): string {
  if (position === 'ALL') return 'All positions';
  if (position === 'DPP') return 'Dual-position (DPP)';
  return position;
}

function buildPositionOptions(availablePositions: readonly string[]): string[] {
  const normalized = new Set<string>(STANDARD_POSITIONS);
  for (const pos of availablePositions) {
    const trimmed = pos.trim().toUpperCase();
    if (trimmed && !trimmed.includes('/')) {
      normalized.add(trimmed);
    }
  }
  return Array.from(normalized);
}

interface PlayerGridControlsProps {
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  searchQuery: string;
  onSearchChange: (query: string) => void;
  positionFilter: string;
  onPositionFilterChange: (position: string) => void;
  availablePositions: string[];
  availableClubs?: string[];
  clubFilter?: string;
  onClubFilterChange?: (club: string) => void;
  movementFilter?: PlayerMovementFilter;
  onMovementFilterChange?: (movement: PlayerMovementFilter) => void;
  availableByeRounds?: readonly number[];
  byeFilter?: ByeRoundFilter;
  onByeFilterChange?: (bye: ByeRoundFilter) => void;
  minGames?: number;
  onMinGamesChange?: (minGames: number) => void;
  shortlistFilter?: ShortlistFilter;
  onShortlistFilterChange?: (filter: ShortlistFilter) => void;
  ownershipFilter?: OwnershipFilter;
  onOwnershipFilterChange?: (ownership: OwnershipFilter) => void;
  statBasis?: StatDisplayBasis;
  onStatBasisChange?: (basis: StatDisplayBasis) => void;
  visibleCategories?: FantasyCategoryKey[];
  puntedCategories?: FantasyCategoryKey[];
  onTogglePuntCategory?: (category: FantasyCategoryKey) => void;
  onResetPunts?: () => void;
  sortBy: PlayerGridSortKey;
  onSortChange: (sort: PlayerGridSortKey) => void;
  statSeason?: number | null;
  statSeasons?: number[];
  referenceYear?: number | null;
  onStatSeasonChange?: (season: number) => void;
  filteredPlayerCount: number;
  totalPlayers: number;
  hasActiveFilters: boolean;
  onClearAllFilters?: () => void;
  onExportCsv?: () => void;
  canManageShortlist?: boolean;
  canManageQueue?: boolean;
}

export function PlayerGridControls({
  searchInputRef,
  searchQuery,
  onSearchChange,
  positionFilter,
  onPositionFilterChange,
  availablePositions,
  availableClubs = [],
  clubFilter = 'ALL',
  onClubFilterChange,
  movementFilter = 'ALL',
  onMovementFilterChange,
  availableByeRounds = DEFAULT_BYE_ROUNDS,
  byeFilter = 'ALL',
  onByeFilterChange,
  minGames = 0,
  onMinGamesChange,
  shortlistFilter = 'ALL',
  onShortlistFilterChange,
  ownershipFilter = 'ALL',
  onOwnershipFilterChange,
  statBasis = 'perGame',
  onStatBasisChange,
  visibleCategories = [],
  puntedCategories = [],
  onTogglePuntCategory,
  onResetPunts,
  sortBy,
  onSortChange,
  statSeason,
  statSeasons = [],
  referenceYear,
  onStatSeasonChange,
  filteredPlayerCount,
  totalPlayers,
  hasActiveFilters,
  onClearAllFilters,
  onExportCsv,
  canManageShortlist = true,
  canManageQueue = canManageShortlist,
}: PlayerGridControlsProps): React.JSX.Element {
  const positionOptions = buildPositionOptions(availablePositions);
  const quickSeasons = statSeasons.slice(0, 3);
  const anchorYear = referenceYear ?? statSeasons[0] ?? null;

  // Laid out by the panel's own width: the draft room puts it in a narrow column of a wide window.
  return (
    <div className="@container border-b border-border bg-card px-4 py-4 sm:px-5">
      {quickSeasons.length > 1 && onStatSeasonChange ? (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div
            className="flex flex-wrap items-center gap-2"
            role="group"
            aria-label="Quick season switcher"
          >
            {quickSeasons.map((season) => {
              const isPicked = statSeason === season;
              const subtitle = formatSeasonChipSubtitle(season, anchorYear);
              return (
                <button
                  key={season}
                  type="button"
                  aria-pressed={isPicked}
                  onClick={() => onStatSeasonChange(season)}
                  className={cn(chipStyles({ picked: isPicked }), 'px-3 text-xs')}
                >
                  <span>{season}</span>
                  {subtitle ? (
                    <span
                      className={cn(
                        'font-normal',
                        isPicked ? 'text-warning-foreground' : 'text-muted-foreground'
                      )}
                    >
                      · {subtitle}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          {onStatBasisChange ? (
            <div className="flex items-center gap-2" role="group" aria-label="Stat display basis">
              <button
                type="button"
                aria-pressed={statBasis === 'perGame'}
                onClick={() => onStatBasisChange('perGame')}
                className={cn(chipStyles({ picked: statBasis === 'perGame' }), 'px-3 text-xs')}
              >
                Per game
              </button>
              <button
                type="button"
                aria-pressed={statBasis === 'totals'}
                onClick={() => onStatBasisChange('totals')}
                className={cn(chipStyles({ picked: statBasis === 'totals' }), 'px-3 text-xs')}
              >
                Season totals
              </button>
            </div>
          ) : null}
        </div>
      ) : onStatBasisChange ? (
        <div className="mb-3 flex flex-wrap items-center justify-end gap-x-2 gap-y-2">
          <div className="flex items-center gap-2" role="group" aria-label="Stat display basis">
            <button
              type="button"
              aria-pressed={statBasis === 'perGame'}
              onClick={() => onStatBasisChange('perGame')}
              className={cn(chipStyles({ picked: statBasis === 'perGame' }), 'px-3 text-xs')}
            >
              Per game
            </button>
            <button
              type="button"
              aria-pressed={statBasis === 'totals'}
              onClick={() => onStatBasisChange('totals')}
              className={cn(chipStyles({ picked: statBasis === 'totals' }), 'px-3 text-xs')}
            >
              Season totals
            </button>
          </div>
        </div>
      ) : null}

      <div className="grid gap-3 @lg:grid-cols-3 @5xl:grid-cols-[minmax(0,1fr)_11rem_12rem_13rem]">
        <div className="@lg:col-span-3 @5xl:col-span-1">
          <label htmlFor="player-search" className={fieldLabelStyles}>
            Search players
          </label>
          <div className="relative mt-1">
            <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
              <svg
                className="h-5 w-5 text-muted-foreground"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
                />
              </svg>
            </div>
            <input
              ref={searchInputRef}
              id="player-search"
              type="search"
              enterKeyHint="search"
              value={searchQuery}
              onChange={(event) => onSearchChange(event.target.value)}
              placeholder="Search players by name, position, or club..."
              className={cn(fieldStyles(), 'pl-10')}
            />
          </div>
        </div>

        <div>
          <label htmlFor="stats-season" className={fieldLabelStyles}>
            Stats season
          </label>
          <select
            id="stats-season"
            value={statSeason ?? ''}
            onChange={(event) => onStatSeasonChange?.(Number(event.target.value))}
            disabled={!onStatSeasonChange || statSeasons.length === 0}
            className={cn(fieldStyles(), 'mt-1 block')}
          >
            {statSeasons.length === 0 ? (
              <option value="">Stats season</option>
            ) : (
              statSeasons.map((season) => (
                <option key={season} value={season}>
                  {formatSeasonOptionLabel(season, anchorYear)}
                </option>
              ))
            )}
          </select>
        </div>

        <div>
          <label htmlFor="position-filter" className={fieldLabelStyles}>
            Position
          </label>
          <select
            id="position-filter"
            value={positionFilter}
            onChange={(event) => onPositionFilterChange(event.target.value)}
            className={cn(fieldStyles(), 'mt-1 block')}
          >
            {positionOptions.map((position) => (
              <option key={position} value={position}>
                {positionOptionLabel(position)}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="sort-by" className={fieldLabelStyles}>
            Sort by
          </label>
          <select
            id="sort-by"
            value={sortBy}
            onChange={(event) => onSortChange(event.target.value as PlayerGridSortKey)}
            className={cn(fieldStyles(), 'mt-1 block')}
          >
            <option value="statlyZ">Sort by Statly Z</option>
            <option value="vorp">Sort by VORP (scarcity)</option>
            <option value="yoy">Sort by YoY Z trend</option>
            <option value="games">Sort by games played</option>
            <option value="tog">Sort by TOG%</option>
            <option value="adp">Sort by ADP</option>
            <option value="adpDelta">Sort by ADP value</option>
            <option value="name">Sort by name</option>
            <option value="position">Sort by position</option>
            <option value="club">Sort by club</option>
            {visibleCategories.map((category) => (
              <option key={category} value={`category:${category}`}>
                Sort by {FANTASY_CATEGORIES[category].label.toLowerCase()}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div
        className={cn(
          'mt-3 grid gap-3 @xs:grid-cols-2 @lg:grid-cols-3',
          onOwnershipFilterChange ? '@5xl:grid-cols-6' : '@3xl:grid-cols-5'
        )}
      >
        {onMovementFilterChange ? (
          <div>
            <label htmlFor="movement-filter" className={fieldLabelStyles}>
              Role changes
            </label>
            <select
              id="movement-filter"
              value={movementFilter}
              onChange={(event) =>
                onMovementFilterChange(event.target.value as PlayerMovementFilter)
              }
              className={cn(fieldStyles(), 'mt-1 block')}
            >
              <option value="ALL">All roles and clubs</option>
              <option value="POSITION_CHANGE">Position changes</option>
              <option value="GAINED_DPP">Gained dual position (DPP)</option>
              <option value="GAINED_DEF">New DEF eligibility</option>
              <option value="GAINED_MID">New MID eligibility</option>
              <option value="GAINED_RUC">New RUC eligibility</option>
              <option value="GAINED_FWD">New FWD eligibility</option>
              <option value="CLUB_CHANGE">Changed AFL club</option>
            </select>
          </div>
        ) : null}

        {onClubFilterChange ? (
          <div>
            <label htmlFor="club-filter" className={fieldLabelStyles}>
              AFL club
            </label>
            <select
              id="club-filter"
              value={clubFilter}
              onChange={(event) => onClubFilterChange(event.target.value)}
              className={cn(fieldStyles(), 'mt-1 block')}
            >
              <option value="ALL">All clubs</option>
              {availableClubs.map((club) => (
                <option key={club} value={club}>
                  {club}
                </option>
              ))}
            </select>
          </div>
        ) : null}

        {onMinGamesChange ? (
          <div>
            <label htmlFor="min-games-filter" className={fieldLabelStyles}>
              Minimum games
            </label>
            <select
              id="min-games-filter"
              value={minGames}
              onChange={(event) => onMinGamesChange(Number(event.target.value))}
              className={cn(fieldStyles(), 'mt-1 block')}
            >
              {MIN_GAMES_OPTIONS.map((floor) => (
                <option key={floor} value={floor}>
                  {floor === 0 ? 'Any games played' : `${floor}+ games`}
                </option>
              ))}
            </select>
          </div>
        ) : null}

        {onByeFilterChange ? (
          <div>
            <label htmlFor="bye-round-filter" className={fieldLabelStyles}>
              Bye round
            </label>
            <select
              id="bye-round-filter"
              value={byeFilter}
              onChange={(event) => onByeFilterChange(event.target.value as ByeRoundFilter)}
              className={cn(fieldStyles(), 'mt-1 block')}
            >
              <option value="ALL">All bye rounds</option>
              {(availableByeRounds.length > 0 ? availableByeRounds : DEFAULT_BYE_ROUNDS).map(
                (round) => (
                  <option key={`avoid-${round}`} value={`AVOID_R${round}`}>
                    Avoid R{round} bye
                  </option>
                )
              )}
              {(availableByeRounds.length > 0 ? availableByeRounds : DEFAULT_BYE_ROUNDS).map(
                (round) => (
                  <option key={`only-${round}`} value={`ONLY_R${round}`}>
                    R{round} bye only
                  </option>
                )
              )}
            </select>
          </div>
        ) : null}

        {onOwnershipFilterChange ? (
          <div>
            <label htmlFor="ownership-filter" className={fieldLabelStyles}>
              Ownership
            </label>
            <select
              id="ownership-filter"
              value={ownershipFilter}
              onChange={(event) => onOwnershipFilterChange(event.target.value as OwnershipFilter)}
              className={cn(fieldStyles(), 'mt-1 block')}
            >
              {OWNERSHIP_OPTIONS.map(({ value, label }) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>
        ) : null}

        {onShortlistFilterChange ? (
          <div>
            <label htmlFor="shortlist-filter" className={fieldLabelStyles}>
              Shortlist
            </label>
            <select
              id="shortlist-filter"
              value={shortlistFilter}
              onChange={(event) => onShortlistFilterChange(event.target.value as ShortlistFilter)}
              className={cn(fieldStyles(), 'mt-1 block')}
            >
              <option value="ALL">
                {onOwnershipFilterChange ? 'All players' : 'All available players'}
              </option>
              {canManageShortlist ? <option value="WATCHLIST">Watchlist only</option> : null}
              {canManageShortlist ? <option value="HIDE_AVOID">Hide Avoid / Fade</option> : null}
              {canManageShortlist ? <option value="AVOID">Avoid / Fade only</option> : null}
              {canManageQueue ? <option value="QUEUED">Pre-draft queue only</option> : null}
              <option value="HEALTHY">Healthy only</option>
            </select>
          </div>
        ) : null}
      </div>

      {visibleCategories.length > 1 && onTogglePuntCategory ? (
        <details className="mt-3 border-t border-border pt-2">
          <summary className={cn(disclosureSummary, 'text-xs font-semibold text-foreground')}>
            What-if category punts
            {puntedCategories.length > 0 ? ` (${puntedCategories.length} punted)` : ''}
          </summary>
          <div className="mt-2 flex flex-wrap items-center gap-2 pb-1">
            {visibleCategories.map((category) => {
              const cat = FANTASY_CATEGORIES[category];
              const isPunted = puntedCategories.includes(category);
              const isLastRemaining =
                !isPunted && puntedCategories.length >= visibleCategories.length - 1;
              return (
                <button
                  key={category}
                  type="button"
                  aria-pressed={isPunted}
                  disabled={isLastRemaining}
                  onClick={() => onTogglePuntCategory(category)}
                  aria-label={`${cat.abbrev}, punt ${cat.label.toLowerCase()}`}
                  className={cn(
                    chipStyles({ picked: isPunted }),
                    'px-3 text-xs disabled:cursor-not-allowed disabled:border-dashed disabled:border-muted-foreground disabled:bg-transparent disabled:text-muted-foreground disabled:hover:bg-transparent'
                  )}
                >
                  <span className={isPunted ? 'line-through' : ''}>{cat.abbrev}</span>
                </button>
              );
            })}
            {puntedCategories.length >= visibleCategories.length - 1 &&
            visibleCategories.length > 1 ? (
              <span className="text-xs text-muted-foreground">
                Keep at least one category active.
              </span>
            ) : null}
            {puntedCategories.length > 0 && onResetPunts ? (
              <button
                type="button"
                onClick={onResetPunts}
                className={buttonStyles({ variant: 'ghost', size: 'sm' })}
              >
                Reset punts
              </button>
            ) : null}
          </div>
        </details>
      ) : null}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm font-medium text-muted-foreground">
        <div>
          Showing {filteredPlayerCount} of {totalPlayers} players
          {hasActiveFilters && (
            <span className="ml-2">Filtered by your current search and sort.</span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onExportCsv && filteredPlayerCount > 0 ? (
            <button
              type="button"
              onClick={onExportCsv}
              className={buttonStyles({
                variant: 'outline',
                size: 'sm',
                className: 'max-sm:min-h-11',
              })}
            >
              Export CSV
            </button>
          ) : null}
          {hasActiveFilters && onClearAllFilters ? (
            <button
              type="button"
              onClick={onClearAllFilters}
              className={buttonStyles({
                variant: 'outline',
                size: 'sm',
                className: 'max-sm:min-h-11',
              })}
            >
              Reset filters
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

interface PlayerGridEmptyStateProps {
  hasActiveFilters: boolean;
  emptyStateMessage?: string;
  className?: string;
  onClearFilters: () => void;
}

export function PlayerGridEmptyState({
  hasActiveFilters,
  emptyStateMessage,
  className,
  onClearFilters,
}: PlayerGridEmptyStateProps): React.JSX.Element {
  return (
    <EmptyState
      title={hasActiveFilters ? 'No players match your filters' : 'No players found'}
      headingLevel={3}
      message={
        hasActiveFilters
          ? 'Clear your search or filters to bring the full board back into view.'
          : (emptyStateMessage ??
            'The player pool is empty right now. Refresh the draft room or try again once players are loaded.')
      }
      action={
        hasActiveFilters ? (
          <button
            type="button"
            onClick={onClearFilters}
            className={buttonStyles({ variant: 'primary' })}
          >
            Clear filters
          </button>
        ) : undefined
      }
      className={cn(
        'h-full min-h-[28rem] justify-center border border-border bg-card text-card-foreground',
        className
      )}
    />
  );
}
