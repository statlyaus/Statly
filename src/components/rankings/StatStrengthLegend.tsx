'use client';

import { useId, useState } from 'react';

import { CategoryLegend } from '@/components/players/phonePlayerRow';
import { buttonStyles } from '@/components/ui/controlStyles';
import { DisclosureChevron } from '@/components/ui/Disclosure';
import { cn } from '@/lib/utils';
import type { FantasyCategoryKey } from '@/types/fantasyCategories';

import { STAT_TIERS } from './statTiers';

/**
 * What the colours mean. On phones it opens from a button, so the players come first, and
 * it also spells out the short stat names, which the table's headings do on a wider screen. It is
 * always on paper.
 */
export function StatStrengthLegend({
  categories,
}: {
  categories: readonly FantasyCategoryKey[];
}): React.JSX.Element {
  const [open, setOpen] = useState(false);
  const panelId = useId();

  return (
    <div className="mt-4 max-md:mt-3">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((current) => !current)}
        className={cn(
          buttonStyles({ variant: 'ghost' }),
          '-ml-3 gap-1 px-3 md:hidden print:hidden'
        )}
      >
        <DisclosureChevron open={open} />
        What the stats and colours mean
      </button>
      <div id={panelId} className={cn('bg-muted p-4', !open && 'max-md:hidden print:block')}>
        <h2 className="text-sm font-medium text-foreground mb-2">Stat strength legend</h2>
        <ul className="flex flex-wrap gap-4 text-xs max-md:gap-2">
          {STAT_TIERS.map(({ label, className, legendClassName }) => (
            <li
              key={label}
              className={`rounded px-2 py-1 [print-color-adjust:exact] ${legendClassName ?? className}`}
            >
              {label}
            </li>
          ))}
        </ul>
        <p className="text-xs text-muted-foreground mt-2">
          Each number is the player&apos;s average per game, or their rate across all games for a
          percentage. Its colour compares them with the rest of the league, and counts for less when
          they have played few games. Choose Z-score to see that comparison as a number, where 0 is
          the league average and 2 or more is elite. An empty box means the stat was not recorded.
        </p>
        <CategoryLegend categories={categories} className="mt-3 md:hidden print:hidden" />
      </div>
    </div>
  );
}
