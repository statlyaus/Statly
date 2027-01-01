'use client';

import { focusOutline, tableStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';
import { formatStat } from './myTeamHelpers';
import { hasGameStarted } from './myTeamLineup';
import { OpponentCell, PlayerCell } from './MyTeamTableParts';
import { TableHead } from './MyTeamTableHead';
import type { MyTeamData } from './myTeamHelpers';
import type { MyTeamPanelState } from './LeagueMyTeamPanel';

/** Squad players not in the lineup, with move and drop actions. */
export function MyTeamBenchTable({
  team,
  data,
}: {
  team: MyTeamPanelState;
  data: MyTeamData;
}): React.JSX.Element {
  const {
    selection,
    now,
    editable,
    round,
    bench,
    statColumns,
    handleDrop,
    tableMinWidthStyle,
    statsById,
    benchAction,
    tapBench,
    handleRowClick,
  } = team;

  return (
    <section
      aria-labelledby="my-team-bench-heading"
      // Takes up the slack when the field beside it is taller.
      className="grow overflow-hidden border border-border bg-card"
    >
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border min-h-[3.25rem] px-4 py-2">
        <h3 id="my-team-bench-heading" className="heading-card text-foreground">
          Bench
        </h3>
        <p className="text-xs text-muted-foreground">
          {bench.length} of {data.rosterPlayers.length} in squad · bench players don&apos;t score
        </p>
      </header>
      {bench.length === 0 ? (
        <p className="px-4 py-3 text-sm text-muted-foreground">
          Every squad player is in this lineup.
        </p>
      ) : (
        <div
          // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- Scrollable table needs a keyboard-scroll target.
          tabIndex={0}
          role="region"
          aria-label="Bench players table"
          className="relative overflow-x-auto focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:-outline-offset-2"
        >
          <table
            className={cn(
              tableStyles.table,
              'min-w-[var(--table-min)] table-fixed sm:min-w-[var(--table-min-sm)]'
            )}
            style={tableMinWidthStyle}
          >
            <caption className="sr-only">Bench players not in the Round {round} lineup</caption>
            <TableHead statColumns={statColumns} />
            <tbody>
              {bench.map((player) => {
                const locked = hasGameStarted(player, now);
                const isSelected =
                  selection?.kind === 'bench' && selection.playerId === player.playerId;
                return (
                  <tr
                    key={player.playerId}
                    aria-label={`Bench: ${player.name}`}
                    data-bench-id={player.playerId}
                    onClick={(event) => handleRowClick(event, () => tapBench(player))}
                    className={cn(
                      tableStyles.row,
                      'h-14',
                      editable && !locked && 'cursor-pointer',
                      isSelected && 'bg-accent'
                    )}
                  >
                    <td
                      className={cn(
                        tableStyles.td,
                        'sticky left-0 z-10 bg-clip-padding py-0 pl-4 pr-2',
                        isSelected ? 'bg-accent' : 'bg-card'
                      )}
                    >
                      <span className="inline-flex h-7 w-12 items-center justify-center rounded border border-border text-[0.75rem] font-bold text-muted-foreground">
                        BN
                      </span>
                    </td>
                    <td
                      className={cn(
                        tableStyles.td,
                        'sticky left-[4.5rem] z-10 bg-clip-padding py-1.5 pl-0 pr-2 shadow-[1px_0_0_0_var(--border)]',
                        isSelected ? 'bg-accent' : 'bg-card'
                      )}
                    >
                      <PlayerCell player={player} locked={locked} />
                    </td>
                    <td className={cn(tableStyles.td, 'whitespace-nowrap px-2 py-0 max-sm:px-1')}>
                      <span className="flex items-center gap-1">
                        {benchAction(player, locked)}
                        {!selection && editable && !locked && player.dropLockedReason ? (
                          <span
                            title={player.dropLockedReason}
                            className="w-[4.5rem] whitespace-normal px-2 text-xs leading-tight text-muted-foreground"
                          >
                            <span aria-hidden="true">Can’t drop yet</span>
                            <span className="sr-only">{player.dropLockedReason}</span>
                          </span>
                        ) : !selection && editable && !locked ? (
                          <button
                            type="button"
                            onClick={() => void handleDrop(player)}
                            aria-label={`Drop ${player.name}`}
                            className={`inline-flex min-h-11 items-center rounded-cut px-2 text-xs font-semibold text-destructive-text hover:bg-muted ${focusOutline}`}
                          >
                            Drop
                          </button>
                        ) : null}
                      </span>
                    </td>
                    <td
                      className={cn(
                        tableStyles.td,
                        'hidden whitespace-nowrap px-2 py-0 min-[108rem]:table-cell'
                      )}
                    >
                      <OpponentCell player={player} locked={locked} />
                    </td>
                    {statColumns.map((column) => (
                      <td
                        key={column.key}
                        className={cn(
                          tableStyles.td,
                          tableStyles.number,
                          'whitespace-nowrap px-1.5 py-0 text-sm text-foreground last:pr-4'
                        )}
                      >
                        {formatStat(statsById[player.playerId]?.values[column.key])}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
