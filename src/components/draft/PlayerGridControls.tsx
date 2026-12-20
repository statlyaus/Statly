'use client';

import React from 'react';

import { EmptyState } from '@/components/ui/EmptyState';
import { buttonStyles, fieldLabelStyles, fieldStyles } from '@/components/ui/controlStyles';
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
      <div className="flex flex-col gap-3 xl:flex-row xl:items-end">
        <div className="flex-1">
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

        <div className="xl:w-44">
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
                  {getStatSeasonLabel(season)}
                </option>
              ))
            )}
          </select>
        </div>

        <div className="xl:w-48">
          <label htmlFor="position-filter" className={fieldLabelStyles}>
            Position
          </label>
          <select
            id="position-filter"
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
            <option value="adp">Sort by ADP</option>
            <option value="name">Sort by name</option>
            <option value="position">Sort by position</option>
            <option value="club">Sort by club</option>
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
