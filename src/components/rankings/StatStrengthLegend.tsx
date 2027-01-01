'use client';

import { useId, useState } from 'react';

import { CategoryLegend } from '@/components/players/phonePlayerRow';
import { buttonStyles } from '@/components/ui/controlStyles';
import { DisclosureChevron } from '@/components/ui/Disclosure';
import { cn } from '@/lib/utils';
import type { FantasyCategoryKey } from '@/types/fantasyCategories';

import { STAT_TIERS } from './statTiers';

/**
 * What the colours and icons mean. On phones it opens from a button, so the players come first, and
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
        <div className="flex flex-wrap gap-4 text-xs max-md:gap-2">
          {STAT_TIERS.map(({ label, range, Icon, className, legendClassName }) => (
            <div key={label} className="flex items-center gap-1">
              <span
                className={`inline-flex items-center gap-1 px-2 py-1 rounded ${legendClassName ?? className}`}
              >
                <Icon aria-hidden="true" className="size-3.5" />
                {label} ({range})
              </span>
            </div>
          ))}
        </div>
        <p className="text-xs text-muted-foreground mt-2">
          Numbers show per-game averages over the games that reported the stat; a dash means the
          stat was not reported. Icons and colours indicate strength relative to league average
          (Z-score), adjusted for how many games the player has played.
        </p>
        <CategoryLegend categories={categories} className="mt-3 md:hidden print:hidden" />
      </div>
    </div>
  );
}
