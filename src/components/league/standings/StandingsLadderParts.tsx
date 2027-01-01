import { ChevronDown, ChevronUp } from 'lucide-react';

import { badgeStyles, focusInset, resultFill, tableStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

import { OpenSpotName } from './StandingsBits';
import { formatPct, formatRecord, type LadderSpot, type StandingsTeam } from './standingsFormat';
import { SORTS, type SortKey } from './standingsLadderSort';

export function SortHeader({
  sort,
  onSort,
  sortKey,
  children,
  align = 'right',
  className = '',
}: {
  sort: { key: SortKey; flipped: boolean };
  onSort: (key: SortKey) => void;
  sortKey: SortKey;
  children: React.ReactNode;
  align?: 'left' | 'right';
  className?: string;
}) {
  const active = sort.key === sortKey;
  const highFirst = SORTS[sortKey].highFirst !== sort.flipped;
  const state = active ? (highFirst ? 'descending' : 'ascending') : undefined;
  return (
    <th
      scope="col"
      aria-sort={state}
      className={cn(
        tableStyles.th,
        align === 'right' && tableStyles.number,
        'px-0 py-2 align-middle',
        className
      )}
    >
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        className={`inline-flex min-h-8 w-full items-center gap-1 rounded-sm px-2 hover:text-foreground ${focusInset} ${
          align === 'right' ? 'justify-end' : 'justify-start'
        } ${active ? 'text-foreground' : ''}`}
      >
        {children}
        <span className="sr-only">, sort by {SORTS[sortKey].label.toLowerCase()}</span>
        {active ? (
          state === 'descending' ? (
            <ChevronDown aria-hidden="true" className="size-3.5" />
          ) : (
            <ChevronUp aria-hidden="true" className="size-3.5" />
          )
        ) : null}
      </button>
    </th>
  );
}

/** The line under the last finals place. */
export function FinalsLineRow({ columnCount }: { columnCount: number }) {
  return (
    <tr aria-hidden="true" className={tableStyles.row}>
      <td colSpan={columnCount} className="bg-card p-0">
        <div className="flex h-8 items-center gap-3">
          <span className="sticky left-0 z-20 flex h-full items-center bg-card pl-4 pr-1">
            <span className={badgeStyles({ tone: 'brand', size: 'md' })}>Finals</span>
          </span>
          <span className="h-0.5 flex-1 bg-primary" />
        </div>
      </td>
    </tr>
  );
}

/** A ladder place no team has taken, with its stat columns left blank. */
export function OpenSpotRow({ spot, columnCount }: { spot: LadderSpot; columnCount: number }) {
  return (
    <tr className={cn(tableStyles.row, 'h-14 bg-card')}>
      <td className={cn(tableStyles.td, 'sticky left-0 z-10 bg-card py-0 pl-4 pr-2')}>
        <span className="block w-6 text-right font-sans text-lg font-bold tabular-nums text-muted-foreground">
          {spot.rank}
        </span>
      </td>
      <td
        className={cn(
          tableStyles.td,
          'sticky left-[5.5rem] z-10 bg-card py-1.5 pl-0 pr-2 shadow-[1px_0_0_0_var(--border)]'
        )}
      >
        <OpenSpotName spot={spot} />
      </td>
      <td colSpan={columnCount - 2} className="p-0" />
    </tr>
  );
}

export function CategoryBar({ team }: { team: StandingsTeam }) {
  const total = team.categoryWins + team.categoryLosses + team.categoryDraws;
  const segments = [
    { key: 'win', count: team.categoryWins },
    { key: 'draw', count: team.categoryDraws },
    { key: 'loss', count: team.categoryLosses },
  ] as const;
  return (
    <span className="flex flex-col items-end gap-1">
      <span className="tabular-nums text-foreground">
        {formatRecord(team.categoryWins, team.categoryLosses, team.categoryDraws)}
        <span className="ml-1.5 text-xs text-muted-foreground">
          {formatPct(team.categoryWinPct)}
        </span>
      </span>
      {/* An ink container with 1px gaps, so the white loss segment and the stone draw both show. */}
      {total > 0 ? (
        <span aria-hidden="true" className="flex h-2 w-full max-w-28 gap-px bg-foreground p-px">
          {segments.map(({ key, count }) =>
            count > 0 ? (
              <span key={key} className={`h-full ${resultFill[key]}`} style={{ flexGrow: count }} />
            ) : null
          )}
        </span>
      ) : (
        <span aria-hidden="true" className="h-2 w-full max-w-28 bg-muted" />
      )}
    </span>
  );
}
