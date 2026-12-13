'use client';

import { useId } from 'react';
import { RefreshCw, ArrowUpDown, ChevronDown, Filter, Search } from 'lucide-react';
import { badgeStyles, buttonStyles, chipStyles, fieldStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';
import { MatchLogFilters } from './MatchLogFilters';
import type { QuickFilter, SortField } from './matchLogTableTypes';
import type { MatchLogTableState } from './useMatchLogTableState';

/**
 * Title, summary figures, refresh, the filter panel and the sort and quick-filter bar. "Filters"
 * is the view's one disclosure button (style guide "Disclosure"): its chevron points down while
 * the panel is hidden and up while it is shown, and the panel opens directly under the header row.
 */
export function MatchLogToolbar({ table }: { table: MatchLogTableState }) {
  const filtersPanelId = useId();
  const {
    playerName,
    onRefresh,
    sortField,
    setSortField,
    sortDirection,
    setSortDirection,
    showFilters,
    setShowFilters,
    quickFilter,
    setQuickFilter,
    filters,
    quickFilterCounts,
    filteredAndSortedLogs,
    handleFilterChange,
    activeFilterCount,
    sortOptions,
    quickFilterLabels,
  } = table;

  return (
    <>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold text-foreground">
            {playerName ? `${playerName}'s match logs` : 'Match logs'}
          </h2>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <span className={badgeStyles({ caps: false })}>
              {filteredAndSortedLogs.length} matches
            </span>
            {activeFilterCount > 0 ? (
              <span className={badgeStyles({ tone: 'brand', caps: false })}>
                {activeFilterCount} filter{activeFilterCount === 1 ? '' : 's'}
              </span>
            ) : null}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowFilters(!showFilters)}
            aria-expanded={showFilters}
            aria-controls={showFilters ? filtersPanelId : undefined}
            className={chipStyles({ picked: showFilters })}
          >
            <Filter aria-hidden="true" className="size-4" />
            Filters
            <ChevronDown
              aria-hidden="true"
              className={cn(
                'size-4 shrink-0 motion-safe:transition-transform',
                showFilters && 'rotate-180'
              )}
            />
          </button>
          {onRefresh && (
            <button type="button" onClick={onRefresh} className={buttonStyles({ size: 'sm' })}>
              <RefreshCw aria-hidden="true" className="size-4" />
              Refresh
            </button>
          )}
        </div>
      </div>

      <MatchLogFilters table={table} id={filtersPanelId} />

      <div className="mb-4 border-t border-border pt-4">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="relative min-w-0 flex-1">
            <label htmlFor="match-log-search" className="sr-only">
              Search match logs
            </label>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              id="match-log-search"
              type="search"
              enterKeyHint="search"
              placeholder="Search season, round, opponent, or ground"
              value={filters.searchTerm}
              onChange={(event) => handleFilterChange('searchTerm', event.target.value)}
              className="h-10 w-full rounded-md border border-border bg-background pl-9 pr-3 text-sm text-foreground outline-none transition placeholder:text-muted-foreground focus:border-ring focus:ring-2 focus:ring-ring/20"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="match-log-sort-field" className="sr-only">
              Sort match logs
            </label>
            <select
              id="match-log-sort-field"
              value={sortField}
              onChange={(event) => {
                setSortField(event.target.value as SortField);
                setSortDirection('desc');
              }}
              className={cn(fieldStyles(), 'w-auto font-medium')}
            >
              {sortOptions.map((option) => (
                <option key={option.field} value={option.field}>
                  Sort by {option.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc')}
              className={buttonStyles()}
              aria-label={`Sort ${sortDirection === 'desc' ? 'low to high' : 'high to low'}`}
            >
              <ArrowUpDown className="size-5" aria-hidden="true" />
              {sortDirection === 'desc' ? 'High first' : 'Low first'}
            </button>
            {(Object.keys(quickFilterLabels) as QuickFilter[]).map((filter) => (
              <button
                key={filter}
                type="button"
                onClick={() => setQuickFilter(filter)}
                className={chipStyles({ picked: quickFilter === filter })}
              >
                {quickFilterLabels[filter]}
                <span
                  className={
                    quickFilter === filter
                      ? 'ml-2 text-warning-foreground/80'
                      : 'ml-2 text-muted-foreground'
                  }
                >
                  {quickFilterCounts[filter]}
                </span>
              </button>
            ))}
          </div>
        </div>
        <div className="mt-2 text-sm text-muted-foreground">
          Sorted by {sortOptions.find((option) => option.field === sortField)?.label ?? 'Round'}{' '}
          {sortDirection === 'desc' ? 'high to low' : 'low to high'}.
        </div>
      </div>
    </>
  );
}
