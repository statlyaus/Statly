import type { ReactNode } from 'react';

import { CategoryLegend } from '@/components/players/phonePlayerRow';
import { cn } from '@/lib/utils';
import type { FantasyCategoryKey } from '@/types/fantasyCategories';

import { STAT_TIER_STYLES } from './statTiers';

/** What the table's numbers and words mean, opened from the Key button. Always on paper. */
export function RankingsKey({
  id,
  open,
  categories,
}: {
  id: string;
  open: boolean;
  categories: readonly FantasyCategoryKey[];
}): React.JSX.Element {
  const entries: [term: string, meaning: ReactNode, className?: string][] = [
    ['Bold', 'Far better than the league average for that stat.', STAT_TIER_STYLES.standout],
    ['Grey', 'Far worse than the league average for that stat.', STAT_TIER_STYLES.weak],
    ['Blank', 'No data for that stat.'],
    [
      'Z-score',
      'How a player compares with the league in one stat. 0 is average, above 0 is better and below 0 is worse. Bold starts at 1. It stays closer to 0 for players with few games.',
    ],
    ['Total Z', 'All of a player\u2019s Z-scores added up. The highest total is ranked first.'],
    [
      'Leave out (punt)',
      'Ranks everyone without a stat you do not plan to win. \u201cUp 3\u201d means a player moved up three places because of it.',
    ],
  ];
  return (
    <div id={id} className={cn('mt-3 bg-muted p-4 text-sm', !open && 'hidden print:block')}>
      <dl className="grid gap-x-8 gap-y-3 md:grid-cols-2 lg:grid-cols-3">
        {entries.map(([term, meaning, className]) => (
          <div key={term}>
            <dt className={className ?? 'font-semibold text-foreground'}>{term}</dt>
            <dd className="text-muted-foreground">{meaning}</dd>
          </div>
        ))}
      </dl>
      <CategoryLegend
        categories={categories}
        className="mt-4 border-t border-border pt-3 text-sm"
      />
    </div>
  );
}
