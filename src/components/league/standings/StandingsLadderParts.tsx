import { ChevronDown, ChevronUp } from 'lucide-react';

import { resultFill, tableStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

import { formatPct, formatRecord, type StandingsTeam } from './standingsFormat';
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
        className={`inline-flex min-h-8 w-full items-center gap-1 rounded-sm px-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-bar ${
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
