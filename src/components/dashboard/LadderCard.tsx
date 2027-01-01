import Link from 'next/link';

import { focusInset, tableStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';
import type { ManagerHomeLeague } from '@/server/dashboard/managerHome';

/** The top four and you, beside the activity when you are in a single league. */
export function LadderCard({ league }: { league: ManagerHomeLeague }) {
  if (!league.ladder || league.ladder.length === 0) return null;
  const rows = league.ladder;
  const headingId = `ladder-${league.leagueId}`;
  return (
    <section aria-labelledby={headingId} className="overflow-hidden border border-border bg-card">
      <h2 id={headingId} className="heading-card border-b border-border px-4 py-3 text-foreground">
        Ladder
      </h2>
      <table className={cn(tableStyles.table, 'table-fixed')}>
        <caption className="sr-only">{league.leagueName} ladder</caption>
        <colgroup>
          <col className="w-11" />
          <col />
          <col className="w-16" />
          <col className="w-16" />
        </colgroup>
        <thead>
          <tr className={tableStyles.headRow}>
            <th
              scope="col"
              className={cn(tableStyles.th, 'text-foreground', tableStyles.number, 'px-3 py-2')}
            >
              <abbr title="Ladder position" className="no-underline">
                Pos
              </abbr>
            </th>
            <th scope="col" className={cn(tableStyles.th, 'text-foreground', 'px-2 py-2')}>
              Team
            </th>
            <th
              scope="col"
              className={cn(
                tableStyles.th,
                tableStyles.number,
                'bg-muted px-2 py-2 text-foreground'
              )}
            >
              <abbr title="Wins, losses, draws" className="no-underline">
                W–L
              </abbr>
            </th>
            <th
              scope="col"
              className={cn(tableStyles.th, 'text-foreground', tableStyles.number, 'px-3 py-2')}
            >
              <abbr title="Category record, won–lost" className="no-underline">
                Cats
              </abbr>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => {
            const gap = index > 0 && row.position - rows[index - 1].position > 1;
            return (
              <tr
                key={row.position}
                className={cn(
                  tableStyles.row,
                  'h-11',
                  'text-foreground',
                  row.isYou && 'bg-accent font-bold',
                  gap && 'border-t-2 border-t-border'
                )}
              >
                <td className={cn(tableStyles.td, tableStyles.number, 'px-3 py-0')}>
                  {row.position}
                </td>
                <td className={cn(tableStyles.td, 'px-2 py-0')}>
                  <span className="block break-words py-1 leading-snug">
                    {row.teamName}
                    {row.isYou ? <span className="sr-only"> (your team)</span> : null}
                  </span>
                </td>
                <td
                  className={cn(
                    tableStyles.td,
                    tableStyles.number,
                    'px-2 py-0 font-bold',
                    !row.isYou && 'bg-muted/70'
                  )}
                >
                  {row.wins}–{row.losses}
                  {row.draws > 0 ? `–${row.draws}` : ''}
                </td>
                <td
                  className={cn(
                    tableStyles.td,
                    tableStyles.number,
                    'whitespace-nowrap py-0 pl-0 pr-3'
                  )}
                >
                  {row.categoryWins}–{row.categoryLosses}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <Link
        href={`/leagues/${encodeURIComponent(league.leagueId)}?tab=standings`}
        className={`flex min-h-11 items-center justify-center border-t border-border text-sm font-semibold text-foreground hover:bg-muted ${focusInset}`}
      >
        Full ladder
      </Link>
    </section>
  );
}
