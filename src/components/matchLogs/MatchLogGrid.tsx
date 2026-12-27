'use client';

import { Eye } from 'lucide-react';
import { ClubSquare } from '@/components/ui/ClubSquare';
import { buttonStyles, tableStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';
import { formatStatlyZ } from '../players/playerDetailHelpers';
import { formatNumberCell, formatRound, getValueColor, getValueIndicator } from './matchLogFormat';
import { SortButton } from './MatchLogTableParts';
import { sortLabels } from './matchLogTableTypes';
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

const statColumns = [
  { field: 'goals', heading: 'Goals' },
  { field: 'disposals', heading: 'D' },
  { field: 'marks', heading: 'M' },
  { field: 'tackles', heading: 'T' },
  { field: 'clearances', heading: 'CLR' },
  { field: 'inside50s', heading: 'I50' },
  { field: 'rebound50s', heading: 'R50' },
  { field: 'hitouts', heading: 'HO' },
] as const;

function StatlyZValue({ value, averageZ }: { value: number | null; averageZ: number | null }) {
  const indicator = getValueIndicator(value, averageZ);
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
      <span>{formatStatlyZ(value)}</span>
    </span>
  );
}

/** The sortable match log table. */
export function MatchLogGrid({ table }: { table: MatchLogTableState }) {
  const {
    playerName,
    setSelectedMatch,
    averageZ,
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
      aria-label={`${playerName} match logs`}
      className={cn(
        tableStyles.frame,
        'relative max-w-full overflow-x-auto [scrollbar-gutter:stable] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:-outline-offset-2 lg:max-h-[680px] lg:overflow-auto print:max-h-none print:overflow-visible'
      )}
    >
      <table
        className={cn(tableStyles.table, 'table-fixed border-separate border-spacing-0')}
        style={{ minWidth: 820 }}
        aria-label={`${playerName} match logs table`}
        aria-rowcount={filteredAndSortedLogs.length + 1}
      >
        <colgroup>
          <col className="w-20" />
          <col className="w-32" />
          <col className="w-16" />
          <col className="w-14" span={7} />
          <col className="w-24" span={2} />
        </colgroup>
        <thead className="sticky top-0 z-10 border-b border-border bg-muted text-sm font-medium text-muted-foreground print:static">
          <tr className={cn(tableStyles.headRow, 'bg-transparent')}>
            <th
              scope="col"
              aria-sort={ariaSort('season')}
              className={cn(headCell, stickySeason, stickyHead)}
            >
              <SortButton {...sortProps} field="season">
                Season
              </SortButton>
            </th>
            <th
              scope="col"
              aria-sort={ariaSort('round')}
              className={cn(headCell, stickyRound, stickyHead)}
            >
              <SortButton {...sortProps} field="round">
                Round
              </SortButton>
            </th>
            {statColumns.map(({ field, heading }) => (
              <th key={field} scope="col" aria-sort={ariaSort(field)} className={headNumberCell}>
                <SortButton {...sortProps} field={field} align="right">
                  <abbr title={sortLabels[field]} className="no-underline">
                    {heading}
                  </abbr>
                </SortButton>
              </th>
            ))}
            <th scope="col" aria-sort={ariaSort('totalValue')} className={headNumberCell}>
              <SortButton {...sortProps} field="totalValue" align="right">
                <abbr title="Statly Z-score across nine categories" className="no-underline">
                  Statly Z
                </abbr>
              </SortButton>
            </th>
            <th scope="col" className={headNumberCell}>
              Actions
            </th>
          </tr>
        </thead>
        <tbody className="bg-background">
          {filteredAndSortedLogs.map((log, index) => (
            <tr
              key={`${log.round}-${log.opponent}-${log.matchDate ?? 'no-date'}-${index}`}
              className={cn(
                tableStyles.linkRow,
                'group',
                // Separate borders keep the sticky head's rule, so the row rule sits on its cells.
                '[&:last-child>td]:border-b-0 [&>td]:border-b [&>td]:border-border',
                'cursor-pointer duration-200'
              )}
              aria-rowindex={index + 2}
              onClick={() => setSelectedMatch(log)}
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
                <div className="inline-flex items-center gap-2 whitespace-nowrap">
                  <span className="min-w-[1.5rem]">{formatRound(log.round)}</span>
                  <ClubSquare club={log.opponent} />
                </div>
              </td>
              {statColumns.map(({ field }) => (
                <td key={field} className={numberCell}>
                  {formatNumberCell(log[field])}
                </td>
              ))}
              <td
                className={cn(
                  tableStyles.td,
                  tableStyles.number,
                  'px-3 font-semibold',
                  getValueColor(log.totalValue, averageZ)
                )}
              >
                <StatlyZValue value={log.totalValue ?? null} averageZ={averageZ} />
              </td>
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
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
