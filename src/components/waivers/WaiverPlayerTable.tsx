'use client';

import React from 'react';
import Link from 'next/link';

import { CategoryLegend, phoneRow } from '@/components/players/phonePlayerRow';
import { ClubSquare } from '@/components/ui/ClubSquare';
import {
  badgeStyles,
  buttonStyles,
  focusOutline,
  noTilt,
  tableStyles,
} from '@/components/ui/controlStyles';
import { StatlyZInfoPopover } from '@/components/ui/StatlyZInfoPopover';
import { getStatlyZPresentation } from '@/lib/statlyZPresentation';
import { cn } from '@/lib/utils';
import { FANTASY_CATEGORIES, type FantasyCategoryKey } from '@/types/fantasyCategories';
import {
  ACTIONS_COLUMN_WIDTH,
  formatCategoryAverage,
  MOBILE_PLAYER_COLUMN_WIDTH,
  PLAYER_COLUMN_WIDTH,
  PROFILE_COLUMN_WIDTH,
  readCategoryAverage,
  readPlayerTeam,
  STAT_COLUMN_WIDTH,
  type PlayerOption,
} from './waiverHelpers';
import { NoLosersClubLine } from './WaiverPanels';
import { WaiverClaimForm } from './WaiverClaimForm';

export function WaiverPlayerTable({
  players,
  visibleCategories,
  selectedPlayerId,
  isFaab = true,
  bidAmount,
  dropPlayerId,
  minimumBid,
  rosterDropOptions,
  submitting,
  submitError,
  bidBlockedReason,
  onSelectPlayer,
  onBidChange,
  onDropChange,
  onSubmitClaim,
  onAddFreeAgent,
  closed = false,
}: {
  players: PlayerOption[];
  visibleCategories: FantasyCategoryKey[];
  selectedPlayerId: string | null;
  isFaab?: boolean;
  bidAmount: number;
  dropPlayerId: string;
  minimumBid: number;
  rosterDropOptions: PlayerOption[];
  submitting: boolean;
  submitError: string | null;
  bidBlockedReason: string | null;
  onSelectPlayer: (playerId: string | null) => void;
  onBidChange: (value: number) => void;
  onDropChange: (value: string) => void;
  onSubmitClaim?: (player: PlayerOption) => void;
  onAddFreeAgent?: (player: PlayerOption) => void;
  /** Adds and claims are closed for the league: list the players, offer no move. */
  closed?: boolean;
}): React.JSX.Element {
  const statColumnCount = Math.max(visibleCategories.length, 1);
  const tableMinWidth =
    MOBILE_PLAYER_COLUMN_WIDTH +
    PROFILE_COLUMN_WIDTH +
    statColumnCount * STAT_COLUMN_WIDTH +
    ACTIONS_COLUMN_WIDTH;

  return (
    <div className="relative min-h-0">
      <div
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- Scrollable table needs a keyboard-scroll target.
        tabIndex={0}
        role="region"
        aria-label="Available waiver players"
        className="overflow-x-auto max-md:overflow-visible [scrollbar-gutter:stable] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:-outline-offset-2 lg:max-h-[680px] lg:overflow-auto print:max-h-none print:overflow-visible"
      >
        <table
          className={cn(
            tableStyles.table,
            'table-fixed md:min-w-[var(--waiver-table-min)]',
            phoneRow.table
          )}
          style={{ '--waiver-table-min': `${tableMinWidth}px` } as React.CSSProperties}
          aria-label="Available waiver players"
        >
          <caption className="sr-only">
            Available waiver players with Statly Z, league stats, and waiver claim actions.
          </caption>
          <colgroup>
            <col style={{ width: PLAYER_COLUMN_WIDTH }} />
            <col style={{ width: PROFILE_COLUMN_WIDTH }} />
            {visibleCategories.length > 0 ? (
              visibleCategories.map((category) => (
                <col key={category} style={{ width: STAT_COLUMN_WIDTH }} />
              ))
            ) : (
              <col style={{ width: STAT_COLUMN_WIDTH }} />
            )}
            <col style={{ width: ACTIONS_COLUMN_WIDTH }} />
          </colgroup>
          <thead
            className={cn(
              'sticky top-0 z-10 border-b border-border bg-muted text-sm font-medium text-muted-foreground print:static',
              phoneRow.head
            )}
          >
            <tr className={cn(tableStyles.headRow, 'bg-transparent')}>
              <th
                scope="col"
                rowSpan={visibleCategories.length > 0 ? 2 : 1}
                className={cn(tableStyles.th, 'sticky left-0 z-20 bg-muted md:px-5')}
              >
                Player
              </th>
              <th
                scope="col"
                rowSpan={visibleCategories.length > 0 ? 2 : 1}
                className={cn(tableStyles.th, tableStyles.number)}
              >
                <span className="inline-flex items-center justify-end gap-1">
                  Statly Z
                  <StatlyZInfoPopover align="start" />
                </span>
              </th>
              <th
                scope={visibleCategories.length > 0 ? 'colgroup' : 'col'}
                colSpan={visibleCategories.length > 0 ? visibleCategories.length : 1}
                className={cn(tableStyles.th, 'border-x border-border/70')}
              >
                League stats
              </th>
              <th
                scope="col"
                rowSpan={visibleCategories.length > 0 ? 2 : 1}
                className={cn(tableStyles.th, 'md:px-5')}
              >
                Actions
              </th>
            </tr>
            {visibleCategories.length > 0 && (
              <tr className={cn(tableStyles.headRow, 'border-t border-border/70 bg-transparent')}>
                {visibleCategories.map((category) => {
                  const categoryData = FANTASY_CATEGORIES[category];

                  return (
                    <th
                      key={category}
                      scope="col"
                      aria-label={categoryData.label}
                      className={cn(
                        tableStyles.th,
                        tableStyles.number,
                        'border-l border-border/70 px-3 py-2 first:border-l'
                      )}
                      title={categoryData.label}
                    >
                      {categoryData.abbrev}
                    </th>
                  );
                })}
              </tr>
            )}
          </thead>
          <tbody className={phoneRow.body}>
            {players.map((player) => {
              const team = readPlayerTeam(player);
              const isSelected = selectedPlayerId === player.id;
              const statlyZ = getStatlyZPresentation(player);

              return (
                <tr
                  key={player.id}
                  className={cn(
                    tableStyles.row,
                    'group transition-colors hover:bg-muted/50',
                    phoneRow.row,
                    isSelected && 'bg-primary/5'
                  )}
                >
                  <th
                    scope="row"
                    className={cn(
                      tableStyles.td,
                      // Pinned, so it must stay opaque: mix the row's selected and hover tints into the card.
                      'sticky left-0 z-[1] font-normal shadow-[1px_0_0_0_var(--border)] transition-colors group-hover:bg-[color-mix(in_srgb,var(--muted)_50%,var(--card))] md:px-5',
                      isSelected
                        ? 'bg-[color-mix(in_srgb,var(--primary)_5%,var(--card))]'
                        : 'bg-card',
                      phoneRow.player,
                      !isSelected && phoneRow.playerWithAction
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="min-w-0">
                        <div className="break-words text-base font-semibold leading-snug text-foreground">
                          <Link
                            href={`/players/${encodeURIComponent(player.id)}`}
                            className={`rounded-cut underline-offset-2 hover:underline max-md:inline-flex max-md:min-h-11 max-md:items-center ${focusOutline}`}
                          >
                            {player.name}
                          </Link>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground max-md:mt-0">
                          <span className={badgeStyles({ tone: 'neutral', size: 'xs' })}>
                            {player.position || 'UNK'}
                          </span>
                          {player.waiverOnly === false ? (
                            <span
                              className={badgeStyles({ tone: 'brand', size: 'xs', caps: false })}
                            >
                              Free agent
                            </span>
                          ) : player.waiverOnly === true ? (
                            <span
                              className={badgeStyles({ tone: 'warning', size: 'xs', caps: false })}
                            >
                              Waivers
                            </span>
                          ) : null}
                          {team ? <ClubSquare club={team} /> : <span>Club pending</span>}
                          {player.noLosersClub ? (
                            <NoLosersClubLine club={player.noLosersClub} />
                          ) : null}
                        </div>
                      </div>
                    </div>
                  </th>
                  <td
                    data-label="Statly Z"
                    className={cn(
                      tableStyles.td,
                      tableStyles.number,
                      'font-semibold',
                      phoneRow.stat,
                      phoneRow.ranked
                    )}
                  >
                    {statlyZ.state === 'no-data' ? 'No stats' : statlyZ.value}
                  </td>
                  {visibleCategories.length > 0 ? (
                    visibleCategories.map((category) => (
                      <td
                        key={category}
                        data-label={FANTASY_CATEGORIES[category].abbrev}
                        className={cn(
                          tableStyles.td,
                          tableStyles.number,
                          'border-l border-border/60 px-3 font-semibold text-foreground',
                          phoneRow.stat
                        )}
                        aria-label={`${FANTASY_CATEGORIES[category].label}: ${formatCategoryAverage(
                          readCategoryAverage(player, category),
                          category
                        )}`}
                      >
                        <span className="inline-flex min-w-12 justify-end tabular-nums max-md:min-w-0">
                          {formatCategoryAverage(readCategoryAverage(player, category), category)}
                        </span>
                      </td>
                    ))
                  ) : (
                    <td
                      className={cn(
                        tableStyles.td,
                        'border-l border-border/60 text-muted-foreground',
                        phoneRow.stat
                      )}
                    >
                      League categories pending.
                    </td>
                  )}
                  <td
                    className={cn(
                      tableStyles.td,
                      'border-l border-border/60 px-3',
                      isSelected && !closed ? phoneRow.form : phoneRow.action
                    )}
                  >
                    {closed ? (
                      <span className="text-xs text-muted-foreground">Closed</span>
                    ) : isSelected ? (
                      <WaiverClaimForm
                        player={player}
                        isFaab={isFaab}
                        bidAmount={bidAmount}
                        dropPlayerId={dropPlayerId}
                        minimumBid={minimumBid}
                        rosterDropOptions={rosterDropOptions}
                        submitting={submitting}
                        submitError={submitError}
                        bidBlockedReason={bidBlockedReason}
                        onSelectPlayer={onSelectPlayer}
                        onBidChange={onBidChange}
                        onDropChange={onDropChange}
                        onSubmitClaim={onSubmitClaim}
                        onAddFreeAgent={onAddFreeAgent}
                      />
                    ) : (
                      <button
                        type="button"
                        onClick={() => onSelectPlayer(player.id)}
                        className={cn(
                          buttonStyles({ size: 'sm' }),
                          noTilt,
                          'min-h-11 w-full px-3 text-xs'
                        )}
                        aria-label={`Claim ${player.name}`}
                      >
                        Claim
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <CategoryLegend
        categories={visibleCategories}
        className="border-t border-border px-3 py-3 md:hidden"
      />
    </div>
  );
}
