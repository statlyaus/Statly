'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { buttonStyles, fieldLabelStyles, fieldStyles } from '@/components/ui/controlStyles';
import type { MatchLogTableState } from './useMatchLogTableState';

/**
 * Collapsible value and result filters, opened by the "Filters" disclosure button in
 * `MatchLogToolbar`, which renders this panel directly under its header row. `id` is the
 * button's `aria-controls` target.
 */
export function MatchLogFilters({ table, id }: { table: MatchLogTableState; id: string }) {
  const { showFilters, filters, handleFilterChange, clearFilters } = table;

  return (
    <AnimatePresence>
      {showFilters && (
        <motion.div
          id={id}
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: 'auto' }}
          exit={{ opacity: 0, height: 0 }}
          className="mb-4 border-t border-border pt-4"
        >
          <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-[minmax(180px,1fr)_140px_auto]">
            <div className="grid grid-cols-2 gap-2">
              <label htmlFor="min-points-input" className={fieldLabelStyles}>
                <span className="text-xs font-semibold text-muted-foreground">Min value</span>
                <input
                  id="min-points-input"
                  type="number"
                  inputMode="decimal"
                  className={fieldStyles({ size: 'sm', className: 'max-sm:h-11' })}
                  value={filters.minStatlyValue}
                  onChange={(e) => handleFilterChange('minStatlyValue', e.target.value)}
                  aria-label="Minimum Statly value"
                />
              </label>
              <label htmlFor="max-points-input" className={fieldLabelStyles}>
                <span className="text-xs font-semibold text-muted-foreground">Max value</span>
                <input
                  id="max-points-input"
                  type="number"
                  inputMode="decimal"
                  className={fieldStyles({ size: 'sm', className: 'max-sm:h-11' })}
                  value={filters.maxStatlyValue}
                  onChange={(e) => handleFilterChange('maxStatlyValue', e.target.value)}
                  aria-label="Maximum Statly value"
                />
              </label>
            </div>

            <label htmlFor="result-select" className={fieldLabelStyles}>
              <span className="text-xs font-semibold text-muted-foreground">Result</span>
              <select
                id="result-select"
                className={fieldStyles()}
                value={filters.result}
                onChange={(e) => handleFilterChange('result', e.target.value)}
              >
                <option value="all">All results</option>
                <option value="W">Wins</option>
                <option value="L">Losses</option>
                <option value="D">Draws</option>
              </select>
            </label>

            <div className="flex items-end">
              <button type="button" onClick={clearFilters} className={buttonStyles()}>
                <X className="size-4" aria-hidden="true" />
                Clear filters
              </button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
