'use client';

import { tableStyles } from '@/components/ui/controlStyles';
import { formatCategoryMargin } from '@/lib/leagues/matchupPlayers';
import { cn } from '@/lib/utils';
import { FANTASY_CATEGORIES, formatCategoryValue } from '@/types/fantasyCategories';
import { formatStat } from './myTeamHelpers';
import { findAssignment, positionSuitsSlot, SLOT_GROUP_NAMES } from './myTeamLineup';
import { GroupRow, OpponentCell, PlayerCell, SlotBadge } from './MyTeamTableParts';
import { TableHead } from './MyTeamTableHead';
import type { MyTeamPanelState } from './LeagueMyTeamPanel';

/** The selected lineup as a table, grouped by position line, with on-field totals. */
export function MyTeamLineupTable({ team }: { team: MyTeamPanelState }) {
  const {
    assignments,
    data,
    selection,
    squadById,
    editable,
    round,
    statColumns,
    isPlayerLocked,
    selectionName,
    fieldGroups,
    tableMinWidthStyle,
    statsById,
    onFieldTotals,
    onFieldDeltas,
    spotAction,
    tapSpot,
    handleRowClick,
    lineupHeadingRef,
  } = team;

  const autosubTagByPlayerId = new Map<
    string,
    { tone: 'warn' | 'bad'; label: string; title: string }
  >();
  for (const sub of data?.autosubs ?? []) {
    autosubTagByPlayerId.set(sub.replacementPlayerId, {
      tone: 'warn',
      label: sub.outgoingPlayerName ? `Autosub for ${sub.outgoingPlayerName}` : 'Autosub',
      title: `Stepped in from INT ${sub.interchangeSlotIndex + 1} for ${sub.outgoingPlayerName ?? 'starter'}`,
    });
    autosubTagByPlayerId.set(sub.outgoingPlayerId, {
      tone: 'bad',
      label: sub.replacementPlayerName ? `Subbed → ${sub.replacementPlayerName}` : 'Subbed off',
      title: `Replaced by ${sub.replacementPlayerName ?? 'interchange'} (INT ${sub.interchangeSlotIndex + 1})`,
    });
  }

  return (
    <section
      aria-labelledby="my-team-lineup-heading"
      className="overflow-hidden border border-border bg-card"
    >
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border min-h-[3.25rem] px-4 py-2">
        <h3
          id="my-team-lineup-heading"
          ref={lineupHeadingRef}
          tabIndex={-1}
          className="heading-card text-foreground outline-none"
        >
          Round {round} lineup
        </h3>
        {selection ? (
          <p aria-live="polite" className="text-xs font-semibold text-foreground">
            {selection.kind === 'bench'
              ? `Placing ${selectionName ?? 'player'}: choose Here or Swap.`
              : selection.playerId
                ? `Moving ${selectionName ?? 'player'}: choose Here, Swap or Bench. Only spots they can play are offered.`
                : `Filling ${selection.spot.label}: choose a bench player who can play ${selection.spot.slot}.`}
          </p>
        ) : null}
      </header>
      <div
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- Scrollable table needs a keyboard-scroll target.
        tabIndex={0}
        role="region"
        aria-label={`Round ${round} lineup table`}
        className="relative overflow-x-auto focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:-outline-offset-2"
      >
        <table
          className={cn(
            tableStyles.table,
            'min-w-[var(--table-min)] table-fixed sm:min-w-[var(--table-min-sm)]'
          )}
          style={tableMinWidthStyle}
        >
          <caption className="sr-only">Round {round} lineup by position</caption>
          <TableHead statColumns={statColumns} />
          {fieldGroups.map(({ slot, spots: groupSpotsList }, groupIndex) => (
            <tbody
              key={slot}
              aria-label={SLOT_GROUP_NAMES[slot]}
              className={groupIndex > 0 ? 'border-t border-border' : undefined}
            >
              {slot === 'INTERCHANGE' ? (
                <GroupRow
                  label="Interchange · steps in if a starter doesn't play"
                  statCount={statColumns.length}
                />
              ) : null}
              {groupSpotsList.map((spot) => {
                const assignment = findAssignment(assignments, spot);
                const player = assignment ? squadById.get(assignment.playerId) : undefined;
                const locked = assignment ? isPlayerLocked(assignment.playerId) : false;
                const isSelected = selection?.kind === 'spot' && selection.spot.id === spot.id;
                return (
                  <tr
                    key={spot.id}
                    aria-label={`${spot.label}: ${player?.name ?? 'empty'}`}
                    data-spot-id={spot.id}
                    onClick={(event) => handleRowClick(event, () => tapSpot(spot))}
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
                      <SlotBadge spot={spot} />
                    </td>
                    <td
                      className={cn(
                        tableStyles.td,
                        'sticky left-[4.5rem] z-10 bg-clip-padding py-1.5 pl-0 pr-2 shadow-[1px_0_0_0_var(--border)]',
                        isSelected ? 'bg-accent' : 'bg-card'
                      )}
                    >
                      {player ? (
                        <PlayerCell
                          player={player}
                          locked={locked}
                          outOfPosition={
                            positionSuitsSlot(player.position, spot.slot) ? null : spot.slot
                          }
                          autosubTag={autosubTagByPlayerId.get(player.playerId) ?? null}
                        />
                      ) : assignment ? (
                        <span className="text-sm text-muted-foreground">
                          Player no longer in squad
                        </span>
                      ) : (
                        <span className="text-sm font-semibold text-warning-text">Empty</span>
                      )}
                    </td>
                    <td className={cn(tableStyles.td, 'whitespace-nowrap px-2 py-0 max-sm:px-1')}>
                      {spotAction(spot, player, locked)}
                    </td>
                    <td
                      className={cn(
                        tableStyles.td,
                        'hidden whitespace-nowrap px-2 py-0 min-[108rem]:table-cell'
                      )}
                    >
                      {player ? <OpponentCell player={player} locked={locked} /> : null}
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
                        {player ? formatStat(statsById[player.playerId]?.values[column.key]) : ''}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          ))}
          {statColumns.length > 0 ? (
            <tfoot>
              <tr className="border-t border-border bg-muted text-sm">
                <th
                  scope="row"
                  colSpan={2}
                  className={cn(
                    tableStyles.td,
                    'sticky left-0 z-10 bg-muted py-2 text-left font-semibold text-foreground shadow-[1px_0_0_0_var(--border)]'
                  )}
                >
                  On-field total
                </th>
                <td />
                <td className="hidden min-[108rem]:table-cell" />
                {onFieldTotals.map((total, index) => {
                  const column = statColumns[index];
                  const delta = onFieldDeltas?.[index] ?? null;
                  const isPercentage = FANTASY_CATEGORIES[column.key]?.format === 'percentage';
                  const rounded = total === null ? null : Math.round(total * 10) / 10;
                  return (
                    <td
                      key={column.key}
                      className={cn(
                        tableStyles.td,
                        tableStyles.number,
                        'whitespace-nowrap px-1.5 py-2.5 font-bold text-foreground last:pr-4'
                      )}
                    >
                      {isPercentage
                        ? formatCategoryValue(rounded, column.key)
                        : formatStat(rounded)}
                      {delta !== null ? (
                        <span className="block text-xs font-normal tabular-nums text-muted-foreground">
                          {formatCategoryMargin(delta, column.key)}
                        </span>
                      ) : null}
                    </td>
                  );
                })}
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>
    </section>
  );
}
