'use client';

import { useId, useState, type ReactElement, type ReactNode } from 'react';

import { ClubSquare } from '@/components/ui/ClubSquare';
import { badgeStyles, buttonStyles, tableStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';
import type { GauntletPlayerRow } from '@/server/tipping/gauntletView';

import { count, signedMargin } from './gauntletCopy';
import { phoneTarget, smallText } from './gauntletStyles';

/** Names up to this long stay on one line at 390px; longer ones wrap between words. */
const ONE_LINE_NAME = 14;

export interface PlayerColumn {
  readonly key: string;
  readonly header: ReactNode;
  readonly className?: string;
  readonly headerClassName?: string;
  readonly cell: (row: GauntletPlayerRow) => ReactNode;
}

export const placeColumn: PlayerColumn = {
  key: 'place',
  header: (
    <abbr title="Place" className="no-underline">
      #
    </abbr>
  ),
  headerClassName: 'w-8',
  className: 'tabular-nums text-muted-foreground',
  cell: (row) => row.rank,
};

export const playerColumn: PlayerColumn = {
  key: 'player',
  header: 'Player',
  cell: (row) => (
    <span
      className={cn(
        'font-display',
        row.isYou ? 'font-extrabold' : 'font-semibold',
        row.isYou || row.name.length <= ONE_LINE_NAME ? 'whitespace-nowrap' : 'wrap-anywhere'
      )}
    >
      {row.isYou ? 'You' : row.name}
    </span>
  ),
};

export const marginColumn: PlayerColumn = {
  key: 'margin',
  header: 'Margin',
  headerClassName: 'text-right',
  className: 'text-right font-semibold tabular-nums',
  cell: (row) => count(row.margin),
};

/** The club of a shown pick; "Hidden" says the same for no pick and a match still to start. */
export function PickClub({ row }: { readonly row: GauntletPlayerRow }): ReactElement {
  if (row.pick === 'hidden') return <span className="text-muted-foreground">Hidden</span>;
  if (row.pick === 'missed') return <span className="whitespace-nowrap">No pick</span>;
  if (row.pick === 'no-match') {
    return <span className="whitespace-nowrap text-muted-foreground">No match</span>;
  }
  if (row.pick === null) return <span className="text-muted-foreground">None</span>;
  return <ClubSquare club={row.pick.club} />;
}

/** A shown pick on one line: the club, then its margin or where the match is up to. */
export function PickWithMargin({ row }: { readonly row: GauntletPlayerRow }): ReactElement {
  const { pick } = row;
  if (pick === null || typeof pick === 'string') return <PickClub row={row} />;
  const text =
    pick.outcome === 'pending'
      ? 'In play'
      : pick.outcome === 'void'
        ? 'Void'
        : pick.outcome === 'drew'
          ? 'Draw'
          : signedMargin(pick);
  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap">
      <ClubSquare club={pick.club} />
      <span className="tabular-nums text-muted-foreground">{text}</span>
    </span>
  );
}

export function PickResult({ row }: { readonly row: GauntletPlayerRow }): ReactElement {
  const { pick } = row;
  if (pick === 'hidden') return <span className="text-muted-foreground">Yet to play</span>;
  if (pick === 'missed') return <span>Out</span>;
  if (pick === 'no-match') return <span className="text-muted-foreground">Stays in</span>;
  if (pick === null) return <span className="text-muted-foreground">None</span>;
  if (pick.outcome === 'pending') return <span className="text-muted-foreground">In play</span>;
  if (pick.outcome === 'void') return <span className="text-muted-foreground">Abandoned</span>;
  if (pick.outcome === 'drew') {
    return (
      <span className="inline-flex items-center gap-2">
        <span className={badgeStyles({ tone: 'draw', size: 'xs' })}>D</span>
        <span>draw</span>
      </span>
    );
  }
  const won = pick.outcome === 'won';
  return (
    <span className="inline-flex items-center gap-2">
      <span className={badgeStyles({ tone: won ? 'win' : 'loss', size: 'xs' })}>
        {won ? 'W' : 'L'}
      </span>
      {pick.margin === null ? null : <span className="tabular-nums">by {pick.margin}</span>}
    </span>
  );
}

/** Players in the server's order, the first few shown until asked for the rest. */
export function PlayerTable({
  labelledBy,
  columns,
  rows,
  total,
  limit,
  keepViewer = false,
}: {
  readonly labelledBy: string;
  readonly columns: readonly PlayerColumn[];
  readonly rows: readonly GauntletPlayerRow[];
  /** How many there are in all; the server sends at most 200. */
  readonly total: number;
  readonly limit: number;
  /** Show the viewer's own row under the first few when it is further down. */
  readonly keepViewer?: boolean;
}): ReactElement {
  const [expanded, setExpanded] = useState(false);
  const tableId = useId();
  const viewerIndex = rows.findIndex((row) => row.isYou);
  const shown = expanded
    ? rows
    : [...rows.slice(0, limit), ...(keepViewer && viewerIndex >= limit ? [rows[viewerIndex]] : [])];
  const cut = rows.length < total;

  return (
    <>
      <table
        id={tableId}
        aria-labelledby={labelledBy}
        className={cn(tableStyles.compactTable, 'mt-4')}
      >
        <thead>
          <tr className="border-b border-border">
            {columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                className={cn(tableStyles.compactTh, column.headerClassName)}
              >
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {shown.map((row, index) => (
            <tr
              key={`${index}-${row.name}`}
              className={cn('border-b border-border last:border-b-0', row.isYou && 'ground-sun')}
            >
              {columns.map((column) => (
                <td
                  key={column.key}
                  className={cn(tableStyles.compactTd, 'py-2 text-sm', column.className)}
                >
                  {column.cell(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length > limit ? (
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={tableId}
          onClick={() => setExpanded(!expanded)}
          className={cn(buttonStyles({ size: 'sm' }), phoneTarget, 'mt-4')}
        >
          {expanded ? `Show first ${limit}` : `Show ${cut ? 'first' : 'all'} ${count(rows.length)}`}
        </button>
      ) : null}
      {expanded && cut ? (
        <p className={cn(smallText, 'mt-2')}>
          Showing {count(rows.length)} of {count(total)} players.
        </p>
      ) : null}
    </>
  );
}
