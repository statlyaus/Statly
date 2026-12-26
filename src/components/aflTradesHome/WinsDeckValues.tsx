import type { SyntheticEvent } from 'react';

import type { WinsDeckCard } from './winsDeckModel';
import { tableStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';
import { disclosureSummary } from '@/components/ui/Disclosure';

const earlyReadings = ({ points }: WinsDeckCard) =>
  points
    .filter(({ standing }) => standing === 'early')
    .map(({ reading }) => reading)
    .join(', ');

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
              <td className={cn(tableStyles.compactTd, tableStyles.number)}>
                {point.value}
                {/* Hangs beside the number, so the figures stay in line. */}
                {point.standing === 'early' ? (
                  <span aria-hidden="true" className="absolute">
                    *
                  </span>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {card.points.some(({ standing }) => standing === 'early') ? (
        <p className="mt-1 text-xs text-muted-foreground">
          <span aria-hidden="true">* </span>
          <span className="sr-only">{earlyReadings(card)}: </span>
          Part of the trade had no value yet, so it was too early to call.
        </p>
      ) : null}
    </details>
  );
}
