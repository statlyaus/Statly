import { ArrowDown } from 'lucide-react';

import { tableStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';
import type { LeaguePlayerStatDatasetDto } from '@/types/leaguePlayerStats';

/** Column headings shared by the lineup and bench tables. */
export function TableHead({ statColumns }: { statColumns: LeaguePlayerStatDatasetDto['columns'] }) {
  return (
    <thead>
      <tr className={cn(tableStyles.headRow, 'bg-muted')}>
        <th
          scope="col"
          className={cn(tableStyles.th, 'sticky left-0 z-10 w-[4.5rem] bg-muted py-2 pl-4 pr-2')}
        >
          Slot
        </th>
        <th
          scope="col"
          className={cn(
            tableStyles.th,
            'sticky left-[4.5rem] z-10 w-[8.5rem] bg-muted py-2 pl-0 pr-2 sm:w-[10.5rem] min-[120rem]:w-64 shadow-[1px_0_0_0_var(--border)]'
          )}
        >
          Player
        </th>
        <th scope="col" className={cn(tableStyles.th, 'w-[10.25rem] px-2 py-2 max-sm:w-36')}>
          <span className="sr-only">Action</span>
        </th>
        <th
          scope="col"
          className={cn(
            tableStyles.th,
            'hidden w-[5.25rem] whitespace-nowrap px-2 py-2 min-[108rem]:table-cell'
          )}
        >
          <abbr title="Opponent" className="no-underline">
            Opp
          </abbr>
        </th>
        {statColumns.map((column) => (
          <th
            key={column.key}
            scope="col"
            className={cn(
              tableStyles.th,
              tableStyles.number,
              'whitespace-nowrap px-1.5 py-2 last:w-16 last:pr-4 min-[120rem]:last:w-auto'
            )}
          >
            <abbr
              title={
                column.direction === 'LOW_WINS'
                  ? `${column.label}, season average per game (lower wins)`
                  : `${column.label}, season average per game`
              }
              className="no-underline"
            >
              {column.shortLabel}
            </abbr>
            {column.direction === 'LOW_WINS' ? (
              <span className="ml-0.5 inline-flex align-middle">
                <ArrowDown aria-hidden="true" className="size-3" />
                <span className="sr-only"> lower wins</span>
              </span>
            ) : null}
          </th>
        ))}
      </tr>
    </thead>
  );
}
