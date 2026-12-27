'use client';

import { RefreshCw, Info } from 'lucide-react';
import { buttonStyles } from '@/components/ui/controlStyles';
import { EmptyState } from '@/components/ui/EmptyState';
import type { MatchLogTableProps } from './matchLogTableTypes';
import { MatchLogDetailModal } from './MatchLogDetailModal';
import { MatchLogGrid } from './MatchLogGrid';
import { MatchLogToolbar } from './MatchLogToolbar';
import { useMatchLogTableState } from './useMatchLogTableState';

const MatchLogTable = (props: MatchLogTableProps) => {
  const table = useMatchLogTableState(props);
  const { matchLogs, playerName, onRefresh, selectedMatch, filteredAndSortedLogs, clearFilters } =
    table;

  if (matchLogs.length === 0) {
    return (
      <div className="border border-border bg-card p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="heading-card text-card-foreground">Match logs</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Round-by-round AFL category records
            </p>
          </div>
        </div>

        <EmptyState
          title="No match data available"
          headingLevel={3}
          message={`No match logs were returned for ${playerName}.`}
          action={
            <button type="button" onClick={onRefresh} className={buttonStyles()}>
              <RefreshCw className="size-5" aria-hidden="true" />
              Refresh Data
            </button>
          }
          className="mt-5"
        />
      </div>
    );
  }

  return (
    <div className="min-w-0 space-y-3">
      {/* Controls */}
      <div className="min-w-0 border border-border bg-card p-4">
        <div className="min-w-0">
          <MatchLogToolbar table={table} />

          <MatchLogGrid table={table} />

          {filteredAndSortedLogs.length === 0 && (
            <div className="py-8 text-center">
              <Info aria-hidden="true" className="mx-auto mb-2 h-12 w-12 text-muted-foreground" />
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
