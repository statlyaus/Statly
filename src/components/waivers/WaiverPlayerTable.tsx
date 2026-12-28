'use client';

import React from 'react';
import Link from 'next/link';

import { CategoryLegend, LegendItem, phoneRow } from '@/components/players/phonePlayerRow';
import { ClubSquare } from '@/components/ui/ClubSquare';
import {
  badgeStyles,
  buttonStyles,
  focusInset,
  focusOutline,
  noTilt,
  tableStyles,
} from '@/components/ui/controlStyles';
import { StatlyZInfoPopover } from '@/components/ui/StatlyZInfoPopover';
import { getStatlyZPresentation } from '@/lib/statlyZPresentation';
import { cn } from '@/lib/utils';
import {
  computeFitZScore,
  type FreeAgentCategoryDirection,
  type FreeAgentSortDir,
} from '@/lib/waivers/freeAgentOrder';
import { FANTASY_CATEGORIES, type FantasyCategoryKey } from '@/types/fantasyCategories';
import {
  ACTIONS_COLUMN_WIDTH,
  formatCategoryAverage,
  formatPlayerExtraBadge,
  GAMES_COLUMN_WIDTH,
  MOBILE_PLAYER_COLUMN_WIDTH,
  PLAYER_COLUMN_WIDTH,
  PROFILE_COLUMN_WIDTH,
  readCategoryAverage,
  readPlayerRosteredPct,
  readPlayerTeam,
  STAT_COLUMN_WIDTH,
  type PlayerOption,
  type WaiverSortKey,
} from './waiverHelpers';
import { NoLosersClubLine } from './WaiverPanels';
import { WaiverClaimForm } from './WaiverClaimForm';

export function WaiverPlayerTable({
  players,
  visibleCategories,
  categoryDirections,
  focusCategories = [],
  sortBy = 'statlyZ',
  sortDir = 'desc',
  onSortColumn,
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
  categoryDirections?: Partial<Record<FantasyCategoryKey, FreeAgentCategoryDirection>>;
  focusCategories?: readonly FantasyCategoryKey[];
  sortBy?: WaiverSortKey;
  sortDir?: FreeAgentSortDir;
  onSortColumn?: (sort: WaiverSortKey) => void;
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
  const hasCategoryFocus = focusCategories.length > 0;
  const focusSet = new Set(focusCategories);
  const zHeaderSortKey: WaiverSortKey = hasCategoryFocus ? 'needFit' : 'statlyZ';
  const zHeaderSorted = sortBy === 'statlyZ' || sortBy === 'needFit';

  const ariaSort = (key: WaiverSortKey): 'ascending' | 'descending' | undefined =>
    sortBy === key ? (sortDir === 'asc' ? 'ascending' : 'descending') : undefined;

  const renderSortButton = (
    key: WaiverSortKey,
    srLabel: string,
    content: React.ReactNode,
    active = sortBy === key
  ) => (
    <button
      type="button"
      onClick={() => onSortColumn?.(key)}
      className={cn(
        '-mx-1.5 inline-flex min-h-11 items-center justify-end gap-1 rounded-cut px-1.5 font-semibold text-muted-foreground hover:text-foreground',
        active && 'text-foreground',
        focusInset
      )}
    >
      <span aria-hidden="true">{content}</span>
      <span className="sr-only">{srLabel}</span>
      {active ? <span aria-hidden="true">{sortDir === 'asc' ? '▲' : '▼'}</span> : null}
    </button>
  );

  const statColumnCount = Math.max(visibleCategories.length, 1);
  const tableMinWidth =
    MOBILE_PLAYER_COLUMN_WIDTH +
    GAMES_COLUMN_WIDTH +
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
            Available waiver players with games played, Statly Z, league stats, and waiver claim
            actions.
          </caption>
          <colgroup>
            <col style={{ width: PLAYER_COLUMN_WIDTH }} />
            <col style={{ width: GAMES_COLUMN_WIDTH }} />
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
                aria-sort={ariaSort('games')}
                className={cn(tableStyles.th, tableStyles.number, 'px-2 py-0 align-middle')}
              >
                {renderSortButton(
                  'games',
                  'Games played',
                  <abbr title="Games played" className="no-underline">
                    GP
                  </abbr>
                )}
              </th>
              <th
                scope="col"
                rowSpan={visibleCategories.length > 0 ? 2 : 1}
                aria-sort={
                  zHeaderSorted ? (sortDir === 'asc' ? 'ascending' : 'descending') : undefined
                }
                className={cn(tableStyles.th, tableStyles.number, 'px-2 py-0 align-middle')}
              >
                <span className="inline-flex items-center justify-end gap-1">
                  {renderSortButton(
                    zHeaderSortKey,
                    hasCategoryFocus ? 'Fit Z, Statly Z in focused categories' : 'Statly Z',
                    hasCategoryFocus ? 'Fit Z' : 'Statly Z',
                    zHeaderSorted
                  )}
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
                  const lowWins = categoryDirections?.[category] === 'LOW_WINS';
                  const sortKey: WaiverSortKey = `category:${category}`;
                  const label = lowWins ? `${categoryData.label}, lower wins` : categoryData.label;

                  return (
                    <th
                      key={category}
                      scope="col"
                      aria-sort={ariaSort(sortKey)}
                      className={cn(
                        tableStyles.th,
                        tableStyles.number,
                        'border-l border-border/70 px-2 py-0 align-middle first:border-l',
                        focusSet.has(category) && 'text-foreground'
                      )}
                      title={label}
                    >
                      {renderSortButton(
                        sortKey,
                        label,
                        <abbr title={label} className="no-underline">
                          {categoryData.abbrev}
                        </abbr>
                      )}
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
              const rosteredPct = readPlayerRosteredPct(player);
              const extraBadge = formatPlayerExtraBadge(player, focusCategories);
              const actionVerb = player.waiverOnly === false ? 'Add' : 'Claim';
              const statlyZ = hasCategoryFocus
                ? getStatlyZPresentation({
                    statlyZScore: computeFitZScore(player, focusCategories),
                    statlyZBreakdown: (player.statlyZBreakdown ?? []).filter((entry) =>
                      focusSet.has(entry.category)
                    ),
                    statlyZMissingCategories: player.statlyZMissingCategories
                      ? player.statlyZMissingCategories.filter((cat) => focusSet.has(cat))
                      : undefined,
                  })
                : getStatlyZPresentation(player);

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
                          {extraBadge ? (
                            <span
                              className={badgeStyles({
                                tone: extraBadge.tone,
                                size: 'xs',
                                caps: false,
                              })}
                            >
                              {extraBadge.label}
                            </span>
                          ) : null}
                          {team ? <ClubSquare club={team} /> : <span>Club pending</span>}
                          {rosteredPct !== null ? (
                            <span className="tabular-nums">{rosteredPct}% rostered</span>
                          ) : null}
                          {player.noLosersClub ? (
                            <NoLosersClubLine club={player.noLosersClub} />
                          ) : null}
                        </div>
                      </div>
                    </div>
                  </th>
                  <td
                    data-label="GP"
                    className={cn(
                      tableStyles.td,
                      tableStyles.number,
                      'border-l border-border/60 px-3 text-muted-foreground',
                      phoneRow.stat,
                      sortBy === 'games' && phoneRow.ranked
                    )}
                  >
                    {typeof player.gamesPlayed === 'number' ? player.gamesPlayed : '-'}
                  </td>
                  <td
                    data-label={hasCategoryFocus ? 'Fit Z' : 'Statly Z'}
                    className={cn(
                      tableStyles.td,
                      tableStyles.number,
                      'border-l border-border/60 font-semibold',
                      phoneRow.stat,
                      zHeaderSorted && phoneRow.ranked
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
                          phoneRow.stat,
                          sortBy === `category:${category}` && phoneRow.ranked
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
                        visibleCategories={visibleCategories}
                        categoryDirections={categoryDirections}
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
                        aria-label={`${actionVerb} ${player.name}`}
                      >
                        {actionVerb}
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
      >
        <LegendItem short="GP">Games played</LegendItem>
      </CategoryLegend>
    </div>
  );
}
