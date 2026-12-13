'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { Eye } from 'lucide-react';
import { buttonStyles, tableStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';
import {
  formatNumberCell,
  formatRound,
  formatVenue,
  getResultBadge,
  getValueColor,
  getValueIndicator,
} from './matchLogFormat';
import { OpponentCell, SortButton } from './MatchLogTableParts';
import type { MatchLogTableState } from './useMatchLogTableState';

// Separate borders keep the sticky head's rule in place, so head cells carry their own rule.
const headCell = cn(tableStyles.th, 'border-b border-border px-3');
const headNumberCell = cn(headCell, tableStyles.number);
const numberCell = cn(tableStyles.td, tableStyles.number, 'px-3 font-medium');
// Season and Round stay pinned on sideways scroll so each row keeps its identity on a phone.
const stickySeason = 'sticky left-0';
const stickyRound = 'sticky left-20 shadow-[1px_0_0_0_var(--border)]';
const stickyHead = 'z-20 bg-muted';
// Pinned cells stay opaque, so they take the row's hover tint themselves.
const stickyBody =
  'z-[1] bg-background transition-colors group-hover:bg-[color-mix(in_srgb,var(--muted)_50%,var(--background))]';

/** The sortable match log table. */
export function MatchLogGrid({ table }: { table: MatchLogTableState }) {
  const {
    playerName,
    onMatchSelect,
    showAdvancedStats,
    compact,
    setSelectedMatch,
    stats,
    filteredAndSortedLogs,
    sortField,
    sortDirection,
    handleSort,
  } = table;
  const sortProps = { sortField, sortDirection, onSort: handleSort };
  // aria-sort sits on the sorted column only.
  const ariaSort = (field: typeof sortField): 'ascending' | 'descending' | undefined =>
    sortField !== field ? undefined : sortDirection === 'asc' ? 'ascending' : 'descending';

  return (
    <div
      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- Scrollable table needs a keyboard-scroll target.
      tabIndex={0}
      role="region"
      aria-label={`${playerName ?? 'Player'} match logs`}
      className={cn(
        tableStyles.frame,
        'max-w-full overflow-x-auto focus-visible:outline-[3px] focus-visible:outline-dashed focus-visible:outline-ring focus-visible:-outline-offset-[3px] lg:max-h-[680px] lg:overflow-auto print:max-h-none print:overflow-visible'
      )}
    >
      <table
        className={cn(tableStyles.table, 'table-fixed border-separate border-spacing-0')}
        style={{ minWidth: compact ? 980 : 1240 }}
        aria-label={`${playerName ?? 'Player'} match logs table`}
        aria-rowcount={filteredAndSortedLogs.length + 1}
      >
        <colgroup>
          <col className="w-20" />
          <col className="w-20" />
          <col className="w-[260px]" />
          <col className="w-[180px]" />
          {!compact && <col className="w-20" />}
          {!compact && <col className="w-20" />}
          <col className="w-16" />
          <col className="w-16" />
          <col className="w-16" />
          <col className="w-16" />
          {!compact && <col className="w-16" />}
          {!compact && <col className="w-16" />}
          {!compact && <col className="w-16" />}
          <col className="w-24" />
          {!compact && <col className="w-24" />}
        </colgroup>
        <thead className="sticky top-0 z-10 border-b border-border bg-muted text-sm font-medium text-muted-foreground print:static">
          <tr className={cn(tableStyles.headRow, 'bg-transparent')}>
            <th
              scope="col"
              aria-sort={ariaSort('season')}
              className={cn(headCell, stickySeason, stickyHead)}
            >
              <SortButton {...sortProps} field="season" label="season">
                Season
              </SortButton>
            </th>
            <th
              scope="col"
              aria-sort={ariaSort('round')}
              className={cn(headCell, stickyRound, stickyHead)}
            >
              <SortButton {...sortProps} field="round" label="round">
                Round
              </SortButton>
            </th>
            <th scope="col" aria-sort={ariaSort('opponent')} className={headCell}>
              <SortButton {...sortProps} field="opponent" label="opponent">
                Opponent
              </SortButton>
            </th>
            <th scope="col" className={headCell}>
              Ground
            </th>
            {!compact && (
              <th scope="col" className={headCell}>
                Result
              </th>
            )}
            {!compact && (
              <th scope="col" aria-sort={ariaSort('goals')} className={headNumberCell}>
                <SortButton {...sortProps} field="goals" label="goals" align="right">
                  Goals
                </SortButton>
              </th>
            )}
            <th scope="col" aria-sort={ariaSort('disposals')} className={headNumberCell}>
              <SortButton {...sortProps} field="disposals" label="disposals" align="right">
                <abbr title="Disposals" className="no-underline">
                  D
                </abbr>
              </SortButton>
            </th>
            <th scope="col" aria-sort={ariaSort('marks')} className={headNumberCell}>
              <SortButton {...sortProps} field="marks" label="marks" align="right">
                <abbr title="Marks" className="no-underline">
                  M
                </abbr>
              </SortButton>
            </th>
            <th scope="col" aria-sort={ariaSort('tackles')} className={headNumberCell}>
              <SortButton {...sortProps} field="tackles" label="tackles" align="right">
                <abbr title="Tackles" className="no-underline">
                  T
                </abbr>
              </SortButton>
            </th>
            <th scope="col" aria-sort={ariaSort('clearances')} className={headNumberCell}>
              <SortButton {...sortProps} field="clearances" label="clearances" align="right">
                <abbr title="Clearances" className="no-underline">
                  CLR
                </abbr>
              </SortButton>
            </th>
            {!compact && (
              <>
                <th scope="col" aria-sort={ariaSort('inside50s')} className={headNumberCell}>
                  <SortButton {...sortProps} field="inside50s" label="inside 50s" align="right">
                    <abbr title="Inside 50s" className="no-underline">
                      I50
                    </abbr>
                  </SortButton>
                </th>
                <th scope="col" aria-sort={ariaSort('rebound50s')} className={headNumberCell}>
                  <SortButton {...sortProps} field="rebound50s" label="rebound 50s" align="right">
                    <abbr title="Rebound 50s" className="no-underline">
                      R50
                    </abbr>
                  </SortButton>
                </th>
                <th scope="col" aria-sort={ariaSort('hitouts')} className={headNumberCell}>
                  <SortButton {...sortProps} field="hitouts" label="hit-outs" align="right">
                    <abbr title="Hit-outs" className="no-underline">
                      HO
                    </abbr>
                  </SortButton>
                </th>
              </>
            )}
            <th scope="col" aria-sort={ariaSort('totalValue')} className={headNumberCell}>
              <SortButton {...sortProps} field="totalValue" label="total value" align="right">
                Value
              </SortButton>
            </th>
            {showAdvancedStats && !compact && (
              <>
                <th
                  scope="col"
                  aria-sort={ariaSort('superCoachScore')}
                  className={cn(headNumberCell, 'px-2 py-2')}
                >
                  <SortButton
                    {...sortProps}
                    field="superCoachScore"
                    label="SuperCoach score"
                    align="right"
                  >
                    <abbr title="SuperCoach score" className="no-underline">
                      SC Score
                    </abbr>
                  </SortButton>
                </th>
                <th
                  scope="col"
                  aria-sort={ariaSort('dreamTeamScore')}
                  className={cn(headNumberCell, 'px-2 py-2')}
                >
                  <SortButton
                    {...sortProps}
                    field="dreamTeamScore"
                    label="Dream Team score"
                    align="right"
                  >
                    <abbr title="Dream Team score" className="no-underline">
                      DT Score
                    </abbr>
                  </SortButton>
                </th>
                <th scope="col" className={cn(headNumberCell, 'px-2 py-2')}>
                  <abbr title="Time on ground" className="no-underline">
                    TOG%
                  </abbr>
                </th>
              </>
            )}
            {!compact && (
              <th scope="col" className={headNumberCell}>
                Actions
              </th>
            )}
          </tr>
        </thead>
        <tbody className="bg-background">
          <AnimatePresence>
            {filteredAndSortedLogs.map((log, index) => (
              <motion.tr
                key={`${log.round}-${log.opponent}-${log.matchDate ?? 'no-date'}-${index}`}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -20 }}
                transition={{ delay: index * 0.05 }}
                className={cn(
                  tableStyles.linkRow,
                  'group',
                  // Separate borders keep the sticky head's rule, so the row rule sits on its cells.
                  '[&:last-child>td]:border-b-0 [&>td]:border-b [&>td]:border-border',
                  'cursor-pointer duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring'
                )}
                // The full table has a View button in every row, so only the compact table
                // makes the row itself a keyboard stop.
                tabIndex={compact ? 0 : undefined}
                aria-label={
                  compact
                    ? `${log.season ?? 'Unknown season'} round ${formatRound(log.round)} versus ${log.opponent} at ${formatVenue(log.venue)}. Press Enter to review.`
                    : undefined
                }
                aria-rowindex={index + 2}
                onClick={() => {
                  setSelectedMatch(log);
                  onMatchSelect?.(log);
                }}
                onKeyDown={(event) => {
                  if (compact && (event.key === 'Enter' || event.key === ' ')) {
                    event.preventDefault();
                    setSelectedMatch(log);
                    onMatchSelect?.(log);
                  }
                }}
              >
                <td
                  className={cn(
                    tableStyles.td,
                    'px-3 font-semibold text-foreground tabular-nums',
                    stickySeason,
                    stickyBody
                  )}
                >
                  {log.season ?? '—'}
                </td>
                <td
                  className={cn(
                    tableStyles.td,
                    'px-3 font-semibold text-foreground tabular-nums',
                    stickyRound,
                    stickyBody
                  )}
                >
                  {formatRound(log.round)}
                </td>
                <td className={cn(tableStyles.td, 'px-3')}>
                  <OpponentCell opponent={log.opponent} />
                </td>
                <td className={cn(tableStyles.td, 'px-3 text-muted-foreground')}>
                  <span className="block truncate">{formatVenue(log.venue)}</span>
                </td>
                {!compact && (
                  <td className={cn(tableStyles.td, 'px-3')}>{getResultBadge(log.result)}</td>
                )}
                {!compact && <td className={numberCell}>{formatNumberCell(log.goals)}</td>}
                <td className={numberCell}>{formatNumberCell(log.disposals)}</td>
                <td className={numberCell}>{formatNumberCell(log.marks)}</td>
                <td className={numberCell}>{formatNumberCell(log.tackles)}</td>
                <td className={numberCell}>{formatNumberCell(log.clearances)}</td>
                {!compact && (
                  <>
                    <td className={numberCell}>{formatNumberCell(log.inside50s)}</td>
                    <td className={numberCell}>{formatNumberCell(log.rebound50s)}</td>
                    <td className={numberCell}>{formatNumberCell(log.hitouts)}</td>
                  </>
                )}
                <td
                  className={cn(
                    tableStyles.td,
                    tableStyles.number,
                    'px-3 font-semibold',
                    stats ? getValueColor(log.totalValue, stats.avgStatlyValue) : ''
                  )}
                >
                  {typeof log.totalValue === 'number'
                    ? (() => {
                        const indicator = stats
                          ? getValueIndicator(log.totalValue, stats.avgStatlyValue)
                          : null;
                        return (
                          <span className="inline-flex items-center justify-end gap-1">
                            {indicator ? (
                              <>
                                <span aria-hidden="true" className="text-[0.6875rem]">
                                  {indicator.symbol}
                                </span>
                                <span className="sr-only">{indicator.label}</span>
                              </>
                            ) : null}
                            <span>{log.totalValue.toFixed(2)}</span>
                          </span>
                        );
                      })()
                    : '-'}
                </td>
                {showAdvancedStats && !compact && (
                  <>
                    <td className={numberCell}>{log.superCoachScore ?? '—'}</td>
                    <td className={numberCell}>{log.dreamTeamScore ?? '—'}</td>
                    <td className={numberCell}>
                      {log.timeOnGround ? `${log.timeOnGround}%` : '-'}
                    </td>
                  </>
                )}
                {!compact && (
                  <td className={cn(tableStyles.td, tableStyles.number, 'px-3')}>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedMatch(log);
                      }}
                      className={cn(buttonStyles({ size: 'sm' }), 'min-h-11 gap-1 px-3 text-xs')}
                      aria-label={`View ${log.season ?? 'unknown season'} round ${formatRound(log.round)} against ${log.opponent}`}
                    >
                      <Eye aria-hidden="true" className="size-4" />
                      View
                    </button>
                  </td>
                )}
              </motion.tr>
            ))}
          </AnimatePresence>
        </tbody>
      </table>
    </div>
  );
}
