'use client';

import React from 'react';

import { buttonStyles } from '@/components/ui/controlStyles';
import { SearchClearButton } from '@/components/ui/SearchClearButton';
import { cn } from '@/lib/utils';
import type { FantasyCategoryKey } from '@/types/fantasyCategories';

export type PlayerGridSortKey =
  'statlyZ' | 'name' | 'position' | 'club' | 'adp' | `category:${FantasyCategoryKey}`;

function getStatSeasonLabel(season: number): string {
  const currentSeason = new Date().getFullYear();
  if (season === currentSeason) return `${season} current`;
  if (season === currentSeason - 1) return `${season} previous`;
  return String(season);
}

interface PlayerGridControlsProps {
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  searchQuery: string;
  onSearchChange: (query: string) => void;
  positionFilter: string;
  onPositionFilterChange: (position: string) => void;
  availablePositions: string[];
  sortBy: PlayerGridSortKey;
  onSortChange: (sort: PlayerGridSortKey) => void;
  statSeason?: number | null;
  statSeasons?: number[];
  onStatSeasonChange?: (season: number) => void;
  filteredPlayerCount: number;
  totalPlayers: number;
  hasActiveFilters: boolean;
}

export function PlayerGridControls({
  searchInputRef,
  searchQuery,
  onSearchChange,
  positionFilter,
  onPositionFilterChange,
  availablePositions,
  sortBy,
  onSortChange,
  statSeason,
  statSeasons = [],
  onStatSeasonChange,
  filteredPlayerCount,
  totalPlayers,
  hasActiveFilters,
}: PlayerGridControlsProps): React.JSX.Element {
  return (
    <div className="border-b border-border bg-card px-4 py-4 sm:px-5">
      <div className="flex flex-col gap-3 xl:flex-row">
        <div className="flex-1">
          <label htmlFor="player-search" className="sr-only">
            Search players
          </label>
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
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
              className={`block h-12 w-full rounded-cut border border-input bg-field py-2.5 pl-10 ${searchQuery ? 'pr-11' : 'pr-3'} text-sm leading-5 text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring [&::-webkit-search-cancel-button]:appearance-none`}
            />
            {searchQuery ? (
              <SearchClearButton
                onClear={() => {
                  onSearchChange('');
                  searchInputRef.current?.focus();
                }}
              />
            ) : null}
          </div>
        </div>

        <div className="xl:w-44">
          <label htmlFor="stats-season" className="sr-only">
            Stats season
          </label>
          <select
            id="stats-season"
            value={statSeason ?? ''}
            onChange={(event) => onStatSeasonChange?.(Number(event.target.value))}
            disabled={!onStatSeasonChange || statSeasons.length === 0}
            className="block h-12 w-full rounded-cut border border-input bg-field px-3 py-2.5 text-sm leading-5 text-foreground focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring disabled:cursor-not-allowed disabled:opacity-60"
          >
            {statSeasons.length === 0 ? (
              <option value="">Stats season</option>
            ) : (
              statSeasons.map((season) => (
                <option key={season} value={season}>
                  {getStatSeasonLabel(season)}
                </option>
              ))
            )}
          </select>
        </div>

        <div className="xl:w-48">
          <label htmlFor="position-filter" className="sr-only">
            Filter by position
          </label>
          <select
            id="position-filter"
            value={positionFilter}
            onChange={(event) => onPositionFilterChange(event.target.value)}
            className="block h-12 w-full rounded-cut border border-input bg-field px-3 py-2.5 text-sm leading-5 text-foreground focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring"
          >
            {availablePositions.map((position) => (
              <option key={position} value={position}>
                {position === 'ALL' ? 'All Positions' : position}
              </option>
            ))}
          </select>
        </div>

        <div className="xl:w-48">
          <label htmlFor="sort-by" className="sr-only">
            Sort by
          </label>
          <select
            id="sort-by"
            value={sortBy}
            onChange={(event) => onSortChange(event.target.value as PlayerGridSortKey)}
            className="block h-12 w-full rounded-cut border border-input bg-field px-3 py-2.5 text-sm leading-5 text-foreground focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring"
          >
            <option value="statlyZ">Sort by Statly Z</option>
            <option value="adp">Sort by ADP</option>
            <option value="name">Sort by Name</option>
            <option value="position">Sort by Position</option>
            <option value="club">Sort by Club</option>
          </select>
        </div>
      </div>

      <div className="mt-3 text-sm font-medium text-muted-foreground">
        <div>
          Showing {filteredPlayerCount} of {totalPlayers} players
          {hasActiveFilters && (
            <span className="ml-2">Filtered by your current search and sort.</span>
          )}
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
  onScrollToTop: () => void;
}

export function PlayerGridEmptyState({
  hasActiveFilters,
  emptyStateMessage,
  className,
  onClearFilters,
  onScrollToTop,
}: PlayerGridEmptyStateProps): React.JSX.Element {
  return (
    <div
      className={cn(
        'flex h-full min-h-[28rem] flex-col items-center justify-center border border-border bg-card px-6 py-12 text-center text-card-foreground',
        className
      )}
    >
      <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center bg-field text-2xl">
        🔍
      </div>
      <h3 className="text-lg font-semibold text-foreground">
        {hasActiveFilters ? 'No players match your filters' : 'No players found'}
      </h3>
      <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-muted-foreground">
        {hasActiveFilters
          ? 'Clear your search or filters to bring the full board back into view.'
          : (emptyStateMessage ??
            'The player pool is empty right now. Refresh the draft room or try again once players are loaded.')}
      </p>
      {hasActiveFilters && (
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <button
            type="button"
            onClick={onClearFilters}
            className={buttonStyles({ variant: 'primary' })}
          >
            Clear filters
          </button>
          <button type="button" onClick={onScrollToTop} className={buttonStyles()}>
            Scroll to top
          </button>
        </div>
      )}
    </div>
  );
}
