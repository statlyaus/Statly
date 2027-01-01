import type { CSSProperties } from 'react';

import { cn } from '@/lib/utils';
import type { ManagerHomeMatchup } from '@/server/dashboard/managerHome';
import { formatCategoryValue } from '@/types/fantasyCategories';

// A new value is a new element, so it arrives in the winner's full colour and settles to the tint.
const valueStyles =
  'rounded-cut leading-9 text-foreground transition-colors duration-1000 lg:order-none';
const yoursWon =
  'bg-accent font-bold text-primary motion-safe:starting:bg-primary motion-safe:starting:text-primary-foreground';
const theirsWon =
  'bg-muted font-bold motion-safe:starting:bg-foreground motion-safe:starting:text-background';

/** Every category of a matchup, with the winner's number filled: columns on a desktop, rows on a phone. */
export function LeagueCategories({
  teamName,
  opponentName,
  categories,
}: {
  teamName: string;
  opponentName: string;
  categories: ManagerHomeMatchup['categories'];
}) {
  return (
    <div
      style={{ '--categories': categories.length } as CSSProperties}
      className="relative overflow-x-auto border-t border-border px-4 py-4 md:px-6 lg:grid lg:grid-cols-[calc(var(--league-column)+0.75rem)_repeat(var(--categories),minmax(4.25rem,1fr))] lg:items-end lg:gap-x-1 xl:grid-cols-[calc(var(--league-column)+1.25rem)_repeat(var(--categories),minmax(4.25rem,1fr))]"
    >
      <div
        aria-hidden="true"
        className="hidden pr-4 font-display text-sm font-bold leading-9 text-foreground lg:block"
      >
        <p className="truncate">{teamName}</p>
        <p className="mt-1 truncate">{opponentName}</p>
      </div>
      {categories.map(({ key, label, result, yourValue, opponentValue }) => {
        const yours = formatCategoryValue(yourValue, key);
        const theirs = formatCategoryValue(opponentValue, key);
        return (
          <dl
            key={key}
            className="grid grid-cols-[4.5rem_minmax(0,1fr)_4.5rem] items-center gap-y-1 py-0.5 text-center text-sm tabular-nums lg:grid-cols-1 lg:py-0"
          >
            <dt className="order-2 text-xs font-medium leading-tight text-foreground lg:order-none lg:mb-1">
              {label}
            </dt>
            <dd
              key={`yours ${yours}`}
              className={cn(valueStyles, 'order-1', result === 'won' && yoursWon)}
            >
              <span className="sr-only">{teamName} </span>
              {yours}
              {result === 'won' ? <span className="sr-only"> won</span> : null}
            </dd>
            <dd
              key={`theirs ${theirs}`}
              className={cn(valueStyles, 'order-3', result === 'lost' && theirsWon)}
            >
              <span className="sr-only">{opponentName} </span>
              {theirs}
              {result === 'lost' ? <span className="sr-only"> won</span> : null}
            </dd>
          </dl>
        );
      })}
    </div>
  );
}
