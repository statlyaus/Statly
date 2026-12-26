import type { ReactNode } from 'react';

import { FANTASY_CATEGORIES, type FantasyCategoryKey } from '@/types/fantasyCategories';

/**
 * A player as one list row on phones: the name and an action side by side, then the ranking value
 * and the categories as short pairs that wrap. Every class is `max-md:`, so a table can carry them
 * and stay a table from md up. A stat cell names itself with `data-label`, because the header row
 * that names its column is not shown.
 */
export const phoneRow = {
  table: 'max-md:block',
  head: 'max-md:hidden',
  body: 'max-md:block',
  row: 'max-md:relative max-md:flex max-md:flex-wrap max-md:items-center max-md:gap-x-3 max-md:gap-y-1 max-md:px-3 max-md:py-2',
  player:
    'max-md:static max-md:block max-md:w-full max-md:min-w-0 max-md:bg-transparent max-md:p-0 max-md:shadow-none',
  /** Leaves room beside the name for `action`. */
  playerWithAction: 'max-md:w-[calc(100%-6.25rem)]',
  action: 'max-md:static max-md:block max-md:w-[5.5rem] max-md:border-0 max-md:p-0',
  /** The action's place once it has opened into a form. */
  form: 'max-md:order-last max-md:mt-2 max-md:block max-md:w-full max-md:border-0 max-md:p-0',
  stat: 'max-md:order-2 max-md:block max-md:border-0 max-md:p-0 max-md:text-[0.8125rem] max-md:font-medium max-md:leading-5 max-md:text-foreground max-md:before:mr-1 max-md:before:font-normal max-md:before:text-muted-foreground max-md:before:content-[attr(data-label)]',
  /** The value the list is ranked by leads the pairs. */
  ranked: 'max-md:order-1 max-md:font-bold',
} as const;

/** What the short names in the rows stand for; `children` go first. */
export function CategoryLegend({
  categories,
  className = '',
  children,
}: {
  categories: readonly FantasyCategoryKey[];
  className?: string;
  children?: ReactNode;
}): React.JSX.Element {
  return (
    <ul className={`flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground ${className}`}>
      {children}
      {categories.map((key) => {
        const { label, shortLabel = label } = FANTASY_CATEGORIES[key];
        return (
          <LegendItem key={key} short={shortLabel}>
            {label}
          </LegendItem>
        );
      })}
    </ul>
  );
}

export function LegendItem({
  short,
  className,
  children,
}: {
  short: string;
  className?: string;
  children: ReactNode;
}): React.JSX.Element {
  return (
    <li className={className}>
      <span className="font-semibold text-foreground">{short}</span> {children}
    </li>
  );
}
