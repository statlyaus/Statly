'use client';

import { useState } from 'react';

import { formatSigned } from '@/components/aflTradeStory/tradePageModel';
import { tableStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';
import type { GeneralManagerLadderRow } from './generalManagerLadder';
import { ClubSquare } from '@/components/aflTradeStory/ClubBadge';
import { getTeamAbbreviation } from '@/lib/teamLogos';

/**
 * The general managers table: by PAV +/− (the club's whole net) unless the reader picks per trade
 * (owner, 2026-11-27). A second press on the sorted column turns it round.
 */

type SortKey = 'net' | 'perDeal';
const SORT_LABEL: Record<SortKey, string> = { net: 'PAV +/−', perDeal: 'Per trade' };
// What a screen reader says, since "+/−" reads differently with each punctuation setting.
const SORT_SPOKEN: Record<SortKey, string> = { net: 'PAV net', perDeal: 'Per trade' };
type Sort = { readonly key: SortKey; readonly dir: 1 | -1 };

const focusRing = 'focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-solid';

function sortRows(rows: readonly GeneralManagerLadderRow[], { key, dir }: Sort) {
  return [...rows].sort(
    (left, right) =>
      dir * (left[key] - right[key]) ||
      right.net - left.net ||
      left.person.localeCompare(right.person)
  );
}

export function GeneralManagersTable({ rows }: { rows: readonly GeneralManagerLadderRow[] }) {
  const [sort, setSort] = useState<Sort>({ key: 'net', dir: -1 });
  const sortBy = (key: SortKey) =>
    setSort((current) => ({ key, dir: current.key === key ? (-current.dir as 1 | -1) : -1 }));
  const sorted = sortRows(rows, sort);
  const order = sort.dir === -1 ? 'highest' : 'lowest';
  const sortedBy = `General managers of football, by ${SORT_SPOKEN[sort.key]}, ${order} first`;

  return (
    <>
      {/* Says the new order when a sort button changes it, as the home ladder does (WCAG 4.1.3). */}
      <p className="sr-only" aria-live="polite">
        {`${sortedBy}.`}
      </p>
      <table className={cn(tableStyles.table, 'tabular-nums max-sm:text-[0.8125rem] sm:text-base')}>
        <caption className="sr-only">{sortedBy}</caption>
        <thead>
          <tr className={tableStyles.headRow}>
            <th scope="col" className={cn(tableStyles.th, tableStyles.number, 'w-[3ch] px-1')}>
              #
            </th>
            <th scope="col" className={cn(tableStyles.th, 'px-1 sm:px-2')}>
              General manager
            </th>
            <th scope="col" className={cn(tableStyles.th, 'px-1 sm:px-2')}>
              Club
            </th>
            <th scope="col" className={cn(tableStyles.th, 'hidden px-1 sm:table-cell sm:px-2')}>
              Trade years
            </th>
            {/* On a phone the trade count gives way so names and headers stay on one line and the
              table fits a 320px screen (WCAG 1.4.10); a screen reader still hears it with per trade. */}
            <th
              scope="col"
              className={cn(tableStyles.th, tableStyles.number, 'px-1 max-[420px]:hidden sm:px-2')}
            >
              Trades
            </th>
            <SortHeader sortKey="perDeal" sort={sort} onSort={sortBy} />
            <SortHeader sortKey="net" sort={sort} onSort={sortBy} />
          </tr>
        </thead>
        <tbody>
          {sorted.map((row, index) => (
            <tr key={`${row.person}|${row.club}`} className={tableStyles.row}>
              <td className={cn(tableStyles.td, tableStyles.number, 'px-1 text-muted-foreground')}>
                {index + 1}
              </td>
              <th
                scope="row"
                className={cn(
                  tableStyles.td,
                  'min-[380px]:whitespace-nowrap px-1 font-display font-bold sm:px-2'
                )}
              >
                {row.person}
                {row.unconfirmed ? (
                  <>
                    <span aria-hidden="true">*</span>
                    <span className="sr-only"> (dates in the role not confirmed yet)</span>
                  </>
                ) : null}
              </th>
              <td className={cn(tableStyles.td, 'px-1 sm:px-2')}>
                <span className="flex items-center gap-1.5 whitespace-nowrap sm:gap-2">
                  <ClubSquare clubName={row.club} />
                  {/* A phone shows the short name; a screen reader always reads the full one. */}
                  <span className="max-sm:sr-only">{row.club}</span>
                  <span aria-hidden="true" className="sm:hidden">
                    {getTeamAbbreviation(row.club)}
                  </span>
                </span>
              </td>
              <td
                className={cn(
                  tableStyles.td,
                  'hidden whitespace-nowrap px-1 sm:table-cell sm:px-2'
                )}
              >
                {row.firstYear === row.lastYear
                  ? row.firstYear
                  : `${row.firstYear}–${row.lastYear}`}
              </td>
              <td
                className={cn(
                  tableStyles.td,
                  tableStyles.number,
                  'px-1 max-[420px]:hidden sm:px-2'
                )}
              >
                {row.deals}
              </td>
              <td
                className={cn(
                  tableStyles.td,
                  tableStyles.number,
                  'px-1 sm:px-2',
                  sort.key === 'perDeal' && 'font-semibold'
                )}
              >
                {formatSigned(row.perDeal)}
                <PartNotValued row={row} />
                <span className="hidden max-[420px]:sr-only max-[420px]:inline">
                  {`, from ${row.deals} ${row.deals === 1 ? 'trade' : 'trades'}`}
                </span>
              </td>
              <td
                className={cn(
                  tableStyles.td,
                  tableStyles.number,
                  'px-1 sm:px-2',
                  sort.key === 'net' && 'font-semibold'
                )}
              >
                {formatSigned(row.net)}
                <PartNotValued row={row} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

/**
 * Marks a number that part of the trades is missing from. The star hangs beside the number and takes
 * no width, so the figures of a column stay in line.
 */
export function PartNotValued({ row }: { row: GeneralManagerLadderRow }) {
  return row.provisional ? (
    <>
      <span aria-hidden="true" className="absolute">
        *
      </span>
      <span className="sr-only">, part not valued yet</span>
    </>
  ) : null;
}

function SortHeader({
  sortKey,
  sort,
  onSort,
}: {
  sortKey: SortKey;
  sort: Sort;
  onSort: (key: SortKey) => void;
}) {
  const on = sort.key === sortKey;
  return (
    <th
      scope="col"
      aria-sort={on ? (sort.dir === -1 ? 'descending' : 'ascending') : undefined}
      className={cn(tableStyles.th, tableStyles.number, 'px-1 py-0 sm:px-2')}
    >
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        className={`ml-auto flex min-h-11 items-center justify-end text-right whitespace-nowrap ${
          on ? 'text-foreground' : 'hover:text-foreground'
        } ${focusRing}`}
      >
        <span aria-hidden="true">{SORT_LABEL[sortKey]}</span>
        <span className="sr-only">{SORT_SPOKEN[sortKey]}</span>
        <span aria-hidden="true" className="inline-block w-[1ch]">
          {on ? (sort.dir === -1 ? '↓' : '↑') : ''}
        </span>
      </button>
    </th>
  );
}
