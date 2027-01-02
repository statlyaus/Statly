import { ChevronDown, ChevronUp } from 'lucide-react';

import { focusInset, tableStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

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
        'px-1 py-0 align-middle',
        className
      )}
    >
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        className={`inline-flex min-h-8 w-full items-center gap-1 rounded-sm whitespace-nowrap px-2 hover:text-foreground ${focusInset} ${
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
