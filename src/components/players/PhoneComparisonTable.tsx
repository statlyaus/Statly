import type {
  ComparisonPlayerSummary,
  HeadToHeadComparisonResult,
} from '@/components/draft/playerComparisonModel';
import { badgeStyles, tableStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

interface PhoneComparisonCell {
  playerId: string;
  value: string;
  detail?: string | null;
  mark?: string | null;
  leads?: boolean;
}

interface PhoneComparisonRow {
  key: string;
  label: string;
  lowWins?: boolean;
  punted?: boolean;
  cells: PhoneComparisonCell[];
}

function surnameOf(name: string): string {
  const parts = name.trim().split(/\s+/);
  return parts.length > 1 ? parts.slice(1).join(' ') : name;
}

/** A name short enough for a phone: the surname, with an initial when two players share it. */
export function phonePlayerName(name: string, allNames: readonly string[]): string {
  const surname = surnameOf(name);
  const shared = allNames.filter((other) => surnameOf(other) === surname).length > 1;
  return shared && surname !== name ? `${name.trim()[0]} ${surname}` : surname;
}

function buildRows(
  { players, rows, activeCategoryCount }: HeadToHeadComparisonResult,
  formatZ: (value: number | null) => string
): PhoneComparisonRow[] {
  const summary = (
    label: string,
    cell: (entry: ComparisonPlayerSummary) => Omit<PhoneComparisonCell, 'playerId'>
  ): PhoneComparisonRow => ({
    key: label,
    label,
    cells: players.map((entry) => ({ playerId: entry.player.id, ...cell(entry) })),
  });
  return [
    summary('Category wins', (entry) => ({
      value: `${entry.categoryWins} of ${activeCategoryCount}`,
      detail: entry.categoryTies > 0 ? `${entry.categoryTies} tied` : null,
    })),
    summary('Statly Z', (entry) => ({
      value: formatZ(entry.statlyZScore),
      detail: entry.yoyZDelta !== null ? `${formatZ(entry.yoyZDelta)} YoY` : null,
      mark: entry.isOverallLeader ? 'Top Z' : null,
      leads: entry.isOverallLeader,
    })),
    summary('Positional VORP', (entry) => ({
      value: formatZ(entry.vorpScore),
      detail: entry.vorpPosition,
      mark: entry.isVorpLeader ? 'Top VORP' : null,
      leads: entry.isVorpLeader,
    })),
    summary('Games played', (entry) => ({
      value: String(entry.gamesPlayed),
      detail: entry.timeOnGroundPct !== null ? `${entry.timeOnGroundPct.toFixed(1)}% TOG` : null,
    })),
    ...(players.some((entry) => entry.adp !== null || entry.rosteredPct !== null)
      ? [
          summary('Consensus ADP', (entry) => {
            const { adp, adpValueDelta: delta, rosteredPct } = entry;
            const shift =
              delta !== null && Math.abs(delta) >= 4
                ? ` (${delta > 0 ? '+' : ''}${delta.toFixed(1)})`
                : '';
            return {
              value: adp !== null ? `${adp}${shift}` : '—',
              detail: rosteredPct !== null ? `${rosteredPct}% owned` : null,
            };
          }),
        ]
      : []),
    ...rows.map((row) => ({
      key: row.category,
      label: row.label,
      lowWins: row.direction === 'LOW_WINS',
      punted: row.isPunted,
      cells: row.cells.map((cell) => ({
        playerId: cell.playerId,
        value: cell.formattedValue,
        detail: cell.zScore !== null && !row.isPunted ? `${formatZ(cell.zScore)} Z` : null,
        mark: cell.isWinner ? 'Lead' : cell.isTiedTop ? 'Tied' : null,
        leads: cell.isWinner && !row.isPunted,
      })),
    })),
  ];
}

/**
 * The comparison on a phone, with nothing to drag sideways. Two players face each other across the
 * stat's name. Otherwise the name takes a line of its own and every player gets an equal column.
 * The names stay in view while the drawer scrolls; -top-3 takes up its top padding.
 */
export function PhoneComparisonTable({
  comparison,
  formatZ,
}: {
  comparison: HeadToHeadComparisonResult;
  formatZ: (value: number | null) => string;
}): React.JSX.Element {
  const { players } = comparison;
  const rows = buildRows(comparison, formatZ);
  const names = players.map((entry) => entry.player.name);
  const faceToFace = players.length === 2;
  const heads = players.map(({ player }, index) => (
    <th
      key={player.id}
      scope="col"
      className={cn(
        'sticky -top-3 z-10 border-b border-border bg-muted px-2 py-2 align-bottom text-xs font-semibold leading-tight text-foreground wrap-anywhere',
        faceToFace && (index === 0 ? 'w-29 pl-4' : 'w-29 pr-4 text-right')
      )}
    >
      <span aria-hidden="true">{phonePlayerName(player.name, names)}</span>
      <span className="sr-only">{player.name}</span>
    </th>
  ));

  return (
    <div className="-mx-4 border-y border-border">
      <table className={cn(tableStyles.table, 'table-fixed border-separate border-spacing-0')}>
        <caption className="sr-only">
          Side-by-side category comparison across pinned draft targets
        </caption>
        <thead>
          <tr>
            {heads[0]}
            {faceToFace ? (
              <th
                scope="col"
                className="sticky -top-3 z-10 border-b border-border bg-muted px-1 py-2 align-bottom text-center text-xs font-semibold text-muted-foreground"
              >
                Stat
              </th>
            ) : null}
            {heads.slice(1)}
          </tr>
        </thead>
        {faceToFace ? (
          <tbody>
            {rows.map((row) => (
              <tr key={row.key}>
                <ValueCell row={row} cell={row.cells[0]} side="left" />
                <th
                  scope="row"
                  className={cn(
                    'border-b border-border px-1 py-2 text-center text-sm font-normal leading-tight',
                    row.punted ? 'text-muted-foreground line-through' : 'text-foreground'
                  )}
                >
                  <RowLabel row={row} />
                </th>
                <ValueCell row={row} cell={row.cells[1]} side="right" />
              </tr>
            ))}
          </tbody>
        ) : (
          rows.map((row) => (
            <tbody key={row.key}>
              <tr>
                <th
                  scope="rowgroup"
                  colSpan={players.length}
                  className={cn(
                    'px-2 pt-2 text-left text-sm font-normal leading-tight',
                    row.punted ? 'text-muted-foreground line-through' : 'text-foreground'
                  )}
                >
                  <RowLabel row={row} />
                </th>
              </tr>
              <tr>
                {row.cells.map((cell) => (
                  <ValueCell key={cell.playerId} row={row} cell={cell} />
                ))}
              </tr>
            </tbody>
          ))
        )}
      </table>
    </div>
  );
}

function RowLabel({ row }: { row: PhoneComparisonRow }) {
  return (
    <>
      {row.label}
      {row.lowWins ? <span className="text-xs text-muted-foreground"> (low wins)</span> : null}
    </>
  );
}

function ValueCell({
  row,
  cell,
  side,
}: {
  row: PhoneComparisonRow;
  cell: PhoneComparisonCell;
  side?: 'left' | 'right';
}) {
  return (
    <td
      className={cn(
        'border-b border-border px-2 py-1.5 align-top tabular-nums',
        side === 'left' && 'pl-4',
        side === 'right' && 'pr-4 text-right',
        cell.leads && 'ground-tint',
        row.punted ? 'text-muted-foreground' : 'text-foreground'
      )}
    >
      <span
        className={cn(
          'flex flex-wrap items-center gap-x-1.5 gap-y-0.5',
          // The badge sits beside the stat on both sides, so the value is read from the edge.
          side === 'right' && 'flex-row-reverse'
        )}
      >
        <span
          className={cn(
            'text-base leading-6',
            row.punted && 'line-through',
            cell.leads ? 'font-bold' : 'font-semibold'
          )}
        >
          {cell.value}
        </span>
        {cell.mark ? (
          <span className={badgeStyles({ tone: 'neutral', size: 'xs', caps: false })}>
            {cell.mark}
          </span>
        ) : null}
      </span>
      {cell.detail ? (
        <span className="block text-xs text-muted-foreground">{cell.detail}</span>
      ) : null}
    </td>
  );
}
