import type { SyntheticEvent } from 'react';

import type { WinsDeckCard } from './winsDeckModel';
import { tableStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';
import { disclosureSummary } from '@/components/ui/Disclosure';

/**
 * A card's chart as text, behind "Show the values" as on the trade page's value line: the winner's
 * net PAV at the trade and after each season. The chart only gives these to a pointer.
 */
export function WinsDeckValues({
  card,
  className,
  onToggle,
}: {
  card: WinsDeckCard;
  className?: string;
  onToggle?: (event: SyntheticEvent<HTMLDetailsElement>) => void;
}) {
  return (
    <details className={className} onToggle={onToggle}>
      <summary className={cn(disclosureSummary, 'text-sm text-muted-foreground')}>
        Show the values
      </summary>
      <table className={cn(tableStyles.compactTable, 'text-sm tabular-nums')}>
        <caption className="sr-only">
          {card.clubName}’s net PAV from the {card.year} trade, at the trade and after each season
        </caption>
        <thead>
          <tr className={tableStyles.headRow}>
            <th scope="col" className={tableStyles.compactTh}>
              When
            </th>
            <th scope="col" className={cn(tableStyles.compactTh, tableStyles.number)}>
              Net PAV
            </th>
          </tr>
        </thead>
        <tbody>
          {card.points.map((point) => (
            <tr key={point.reading} className={tableStyles.row}>
              <th scope="row" className={cn(tableStyles.compactTd, 'font-normal')}>
                {point.reading}
              </th>
              <td className={cn(tableStyles.compactTd, tableStyles.number)}>{point.value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}
