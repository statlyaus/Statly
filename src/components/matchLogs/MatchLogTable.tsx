'use client';

import { RefreshCw, Info } from 'lucide-react';
import { buttonStyles } from '@/components/ui/controlStyles';
import { EmptyState } from '@/components/ui/EmptyState';
import { Spinner } from '@/components/ui/Spinner';
import type { MatchLogTableProps } from './matchLogTableTypes';
import { MatchLogDetailModal } from './MatchLogDetailModal';
import { MatchLogFilters } from './MatchLogFilters';
import { MatchLogGrid } from './MatchLogGrid';
import { MatchLogToolbar } from './MatchLogToolbar';
import { useMatchLogTableState } from './useMatchLogTableState';

const MatchLogTable = (props: MatchLogTableProps) => {
  const table = useMatchLogTableState(props);
  const {
    matchLogs,
    playerName,
    isLoading,
    onRefresh,
    className,
    selectedMatch,
    filteredAndSortedLogs,
    clearFilters,
  } = table;

  if (isLoading) {
    return (
      <div className={`border border-border bg-card ${className}`}>
        <div className="flex items-center justify-center py-16">
          <div role="status" aria-live="polite" className="text-center">
            <Spinner className="mb-4" />
            <p className="text-sm text-muted-foreground">Loading match logs...</p>
          </div>
        </div>
      </div>
    );
  }

  if (!matchLogs || matchLogs.length === 0) {
    return (
      <div className={`border border-border bg-card p-5 ${className}`}>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="text-xl font-semibold text-card-foreground">Match logs</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Round-by-round AFL category records
            </p>
          </div>
        </div>

        <EmptyState
          title="No match data available"
          headingLevel={3}
          message={
            playerName
              ? `No match logs were returned for ${playerName}.`
              : 'No match logs were returned for this player.'
          }
          action={
            onRefresh ? (
              <button type="button" onClick={onRefresh} className={buttonStyles()}>
                <RefreshCw className="size-5" aria-hidden="true" />
                Refresh Data
              </button>
            ) : undefined
          }
          className="mt-5"
        />
      </div>
    );
  }

  return (
    <div className={`min-w-0 space-y-3 ${className}`}>
      {/* Controls */}
      <div className="min-w-0 border border-border bg-card p-4">
        <div className="min-w-0">
          <MatchLogToolbar table={table} />

          <MatchLogFilters table={table} />

          <MatchLogGrid table={table} />

          {filteredAndSortedLogs.length === 0 && (
            <div className="py-8 text-center">
              <Info
                aria-hidden="true"
                className="mx-auto mb-2 h-12 w-12 text-muted-foreground/40"
              />
              <p className="text-sm text-muted-foreground">No matches found with current filters</p>
              <button
                type="button"
                onClick={clearFilters}
                className={buttonStyles({ className: 'mt-3' })}
              >
                Clear filters
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Match Detail Modal */}
      {selectedMatch && <MatchLogDetailModal table={table} selectedMatch={selectedMatch} />}
    </div>
  );
};

export default MatchLogTable;
