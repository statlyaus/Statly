'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { buttonStyles, fieldLabelStyles } from '@/components/ui/controlStyles';
import type { MatchLogTableState } from './useMatchLogTableState';

/** Collapsible search, value, round and result filters. */
export function MatchLogFilters({ table }: { table: MatchLogTableState }) {
  const { showFilters, filters, handleFilterChange, clearFilters } = table;

  return (
    <AnimatePresence>
      {showFilters && (
        <motion.div
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: 'auto' }}
          exit={{ opacity: 0, height: 0 }}
          className="mb-4 border-t border-border pt-4"
        >
          <div className="grid grid-cols-[minmax(180px,1fr)_140px_auto] items-end gap-3">
            <div className={fieldLabelStyles}>
              <label
                htmlFor="min-points-input"
                className="mb-1 block text-xs font-semibold text-muted-foreground"
              >
                Statly Value
              </label>
              <div className="flex gap-2">
                <input
                  id="min-points-input"
                  type="number"
                  inputMode="decimal"
                  placeholder="Min"
                  className="h-9 min-w-0 flex-1 rounded-md border border-border bg-background px-3 text-sm text-foreground outline-none transition focus:ring-2 focus:ring-ring"
                  value={filters.minStatlyValue}
                  onChange={(e) => handleFilterChange('minStatlyValue', e.target.value)}
                  aria-label="Minimum Statly value"
                />
                <input
                  id="max-points-input"
                  type="number"
                  inputMode="decimal"
                  placeholder="Max"
                  className="h-9 min-w-0 flex-1 rounded-md border border-border bg-background px-3 text-sm text-foreground outline-none transition focus:ring-2 focus:ring-ring"
                  value={filters.maxStatlyValue}
                  onChange={(e) => handleFilterChange('maxStatlyValue', e.target.value)}
                  aria-label="Maximum Statly value"
                />
              </div>
            </div>

            <div className={fieldLabelStyles}>
              <label
                htmlFor="result-select"
                className="mb-1 block text-xs font-semibold text-muted-foreground"
              >
                Result
              </label>
              <select
                id="result-select"
                className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm text-foreground outline-none transition focus:ring-2 focus:ring-ring"
                value={filters.result}
                onChange={(e) => handleFilterChange('result', e.target.value)}
              >
                <option value="all">All Results</option>
                <option value="W">Wins</option>
                <option value="L">Losses</option>
                <option value="D">Draws</option>
              </select>
            </div>

            <div className="flex items-end">
              <button type="button" onClick={clearFilters} className={buttonStyles({ size: 'sm' })}>
                <X aria-hidden="true" className="size-4" />
                Clear Filters
              </button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
