'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Image from 'next/image';

import { useConfirmDialog } from '@/components/ui/ConfirmDialog';
import { buttonStyles, tableStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';
import { getTeamAbbreviation, getTeamLogo } from '@/lib/teamLogos';
import {
  FANTASY_CATEGORIES,
  REAL_DATA_NINE_CATEGORY_PRESET,
  type FantasyCategoryKey,
} from '@/types/fantasyCategories';
import {
  ACTIONS_COLUMN_WIDTH,
  formatCategoryAverage,
  getSortValue,
  normalizeCategories,
  PLAYER_COLUMN_WIDTH,
  PROFILE_COLUMN_WIDTH,
  readCategoryAverage,
  readPlayerTeam,
  readStatlyZ,
  STAT_COLUMN_WIDTH,
  type PlayerOption,
  type WaiverClaimSubmitResult,
  type WaiverFAABSystemProps,
  type WaiverNoLosersClub,
  type WaiverSortKey,
} from './waiverHelpers';
import {
  ActivityPanel,
  EmptyWaiverTable,
  MyClaimsPanel,
  NoLosersClubLine,
  WaiverOverview,
  WaiverToolbar,
} from './WaiverPanels';

export type { WaiverClaimSubmitResult, WaiverNoLosersClub };

function WaiverPlayerTable({
  players,
  visibleCategories,
  selectedPlayerId,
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
}: {
  players: PlayerOption[];
  visibleCategories: FantasyCategoryKey[];
  selectedPlayerId: string | null;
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
}): React.JSX.Element {
  const statColumnCount = Math.max(visibleCategories.length, 1);
  const tableMinWidth =
    PLAYER_COLUMN_WIDTH +
    PROFILE_COLUMN_WIDTH +
    statColumnCount * STAT_COLUMN_WIDTH +
    ACTIONS_COLUMN_WIDTH;

  return (
    <div className="relative min-h-0">
      <div className="max-h-[680px] overflow-auto">
        <table
          className={cn(tableStyles.table, 'table-fixed')}
          style={{ minWidth: tableMinWidth }}
          aria-label="Available waiver players"
        >
          <caption className="sr-only">
            Available waiver players with profile, league stats, and waiver claim actions.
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
          <thead className="sticky top-0 z-10 border-b border-border bg-muted/95 text-sm font-medium text-muted-foreground backdrop-blur">
            <tr className={cn(tableStyles.headRow, 'bg-transparent')}>
              <th
                scope="col"
                rowSpan={visibleCategories.length > 0 ? 2 : 1}
                className={cn(tableStyles.th, 'sm:px-5')}
              >
                Player
              </th>
              <th
                scope="col"
                rowSpan={visibleCategories.length > 0 ? 2 : 1}
                className={tableStyles.th}
              >
                Profile
              </th>
              <th
                scope={visibleCategories.length > 0 ? 'colgroup' : 'col'}
                colSpan={visibleCategories.length > 0 ? visibleCategories.length : 1}
                className={cn(tableStyles.th, 'border-x border-border/70')}
              >
                League Stats
              </th>
              <th
                scope="col"
                rowSpan={visibleCategories.length > 0 ? 2 : 1}
                className={cn(tableStyles.th, 'sm:px-5')}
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
          <tbody>
            {players.map((player) => {
              const team = readPlayerTeam(player);
              const teamLogo = getTeamLogo(team);
              const teamAbbreviation = getTeamAbbreviation(team);
              const isSelected = selectedPlayerId === player.id;
              const statlyZ = readStatlyZ(player);

              return (
                <tr
                  key={player.id}
                  className={cn(
                    tableStyles.row,
                    'transition-colors hover:bg-muted/50',
                    isSelected && 'bg-primary/5'
                  )}
                >
                  <th scope="row" className={cn(tableStyles.td, 'font-normal sm:px-5')}>
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-md border border-border bg-background p-1.5">
                        <Image
                          src={teamLogo}
                          alt=""
                          aria-hidden="true"
                          width={32}
                          height={32}
                          unoptimized={teamLogo.endsWith('.svg')}
                          className="h-8 max-w-8 object-contain"
                          style={{ width: 'auto' }}
                        />
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-base font-semibold text-foreground">
                          {player.name}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                          <span className="rounded-md border border-border bg-muted px-2 py-0.5 font-semibold text-foreground">
                            {player.position || 'UNK'}
                          </span>
                          <span className="rounded-md border border-border bg-background px-2 py-0.5 font-medium text-foreground">
                            {teamAbbreviation || '-'}
                          </span>
                          <span>{team || 'Club pending'}</span>
                          {player.noLosersClub ? (
                            <NoLosersClubLine club={player.noLosersClub} />
                          ) : null}
                        </div>
                      </div>
                    </div>
                  </th>
                  <td className={tableStyles.td}>
                    <div className="space-y-2">
                      <div>
                        <div className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
                          Statly Z
                        </div>
                        <div className="mt-1 text-lg font-semibold leading-none text-foreground">
                          {statlyZ === null ? 'Pending' : statlyZ.toFixed(2)}
                        </div>
                      </div>
                      <span className="inline-flex rounded-md border border-border bg-muted px-2 py-1 text-xs font-medium text-muted-foreground">
                        On waivers
                      </span>
                    </div>
                  </td>
                  {visibleCategories.length > 0 ? (
                    visibleCategories.map((category) => (
                      <td
                        key={category}
                        className={cn(
                          tableStyles.td,
                          tableStyles.number,
                          'border-l border-border/60 px-3 font-semibold text-foreground'
                        )}
                        aria-label={`${FANTASY_CATEGORIES[category].label}: ${formatCategoryAverage(
                          readCategoryAverage(player, category),
                          category
                        )}`}
                      >
                        <span className="inline-flex min-w-12 justify-end tabular-nums">
                          {formatCategoryAverage(readCategoryAverage(player, category), category)}
                        </span>
                      </td>
                    ))
                  ) : (
                    <td
                      className={cn(
                        tableStyles.td,
                        'border-l border-border/60 text-muted-foreground'
                      )}
                    >
                      League categories pending.
                    </td>
                  )}
                  <td className={cn(tableStyles.td, 'border-l border-border/60 px-3')}>
                    {isSelected ? (
                      <div className="space-y-3">
                        <div className="grid gap-2 sm:grid-cols-2">
                          <div>
                            <label
                              htmlFor={`waiver-bid-${player.id}`}
                              className="text-xs font-medium text-muted-foreground"
                            >
                              FAAB bid
                            </label>
                            <input
                              id={`waiver-bid-${player.id}`}
                              type="number"
                              min={minimumBid}
                              value={bidAmount}
                              onChange={(event) =>
                                onBidChange(Math.max(minimumBid, Number(event.target.value) || 0))
                              }
                              className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring"
                            />
                          </div>
                          <div>
                            <label
                              htmlFor={`waiver-drop-${player.id}`}
                              className="text-xs font-medium text-muted-foreground"
                            >
                              Drop player
                            </label>
                            <select
                              id={`waiver-drop-${player.id}`}
                              value={dropPlayerId}
                              onChange={(event) => onDropChange(event.target.value)}
                              className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring"
                            >
                              <option value="">None</option>
                              {rosterDropOptions.map((option) => (
                                <option key={option.id} value={option.id}>
                                  {option.name}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => onSubmitClaim?.(player)}
                            disabled={
                              !onSubmitClaim ||
                              submitting ||
                              bidBlockedReason !== null ||
                              bidAmount < minimumBid
                            }
                            aria-label={`Submit claim for ${player.name}`}
                            className={cn(
                              buttonStyles({ variant: 'primary', size: 'sm' }),
                              'min-h-11 px-3 text-xs'
                            )}
                          >
                            {submitting ? 'Submitting...' : 'Submit'}
                          </button>
                          <button
                            type="button"
                            onClick={() => onSelectPlayer(null)}
                            disabled={submitting}
                            aria-label={`Cancel claim setup for ${player.name}`}
                            className={cn(buttonStyles({ size: 'sm' }), 'min-h-11 px-3 text-xs')}
                          >
                            Cancel
                          </button>
                        </div>
                        {bidBlockedReason && (
                          <p className="text-xs text-muted-foreground">{bidBlockedReason}</p>
                        )}
                        {submitError && (
                          <p role="alert" className="text-xs text-destructive-text">
                            {submitError}
                          </p>
                        )}
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onSelectPlayer(player.id)}
                        className={cn(buttonStyles({ size: 'sm' }), 'min-h-11 w-full px-3 text-xs')}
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
    </div>
  );
}

export default function WaiverFAABSystem({
  userClaims = [],
  availablePlayers = [],
  rosterDropOptions = [],
  selectedCategories = [...REAL_DATA_NINE_CATEGORY_PRESET],
  onSubmitClaim,
  onCancelClaim,
  activityItems = [],
  currentBalance,
  pendingBids = 0,
  totalBudget,
  balanceStatus = 'loaded',
  userTeamName,
  minimumBid = 1,
  onLoadMorePlayers,
  loadingMorePlayers,
  hasMorePlayers,
  initialPlayerId,
  onSearchPlayers,
  timeZone,
}: WaiverFAABSystemProps): React.JSX.Element {
  const [searchTerm, setSearchTerm] = useState('');
  useEffect(() => {
    onSearchPlayers?.(searchTerm.trim());
  }, [onSearchPlayers, searchTerm]);
  const [positionFilter, setPositionFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState<WaiverSortKey>('statlyZ');
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);
  const { confirm, dialog: confirmDialog } = useConfirmDialog();
  const [dropPlayerId, setDropPlayerId] = useState('');
  const [bidAmount, setBidAmount] = useState(minimumBid);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<string | null>(null);
  const visibleCategories = useMemo(
    () => normalizeCategories(selectedCategories),
    [selectedCategories]
  );
  const availablePositions = useMemo(() => {
    const positions = new Set(
      availablePlayers
        .map((player) => player.position)
        .filter((position): position is string => Boolean(position))
    );
    return ['ALL', ...Array.from(positions).sort()];
  }, [availablePlayers]);
  const filteredPlayers = useMemo(() => {
    const normalizedSearch = searchTerm.trim().toLowerCase();
    const filtered = availablePlayers.filter((player) => {
      const team = readPlayerTeam(player);
      const matchesSearch =
        normalizedSearch.length === 0 ||
        player.name.toLowerCase().includes(normalizedSearch) ||
        team.toLowerCase().includes(normalizedSearch) ||
        (player.position || '').toLowerCase().includes(normalizedSearch);
      const matchesPosition = positionFilter === 'ALL' || player.position === positionFilter;

      return matchesSearch && matchesPosition;
    });

    return filtered.sort((a, b) => {
      const aValue = getSortValue(a, sortBy);
      const bValue = getSortValue(b, sortBy);
      if (aValue < bValue) return sortBy === 'statlyZ' ? 1 : -1;
      if (aValue > bValue) return sortBy === 'statlyZ' ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
  }, [availablePlayers, positionFilter, searchTerm, sortBy]);
  const selectedPlayer = useMemo(
    () => availablePlayers.find((player) => player.id === selectedPlayerId) ?? null,
    [availablePlayers, selectedPlayerId]
  );
  // Never stand the league budget in for a balance that did not load.
  // A league with no budget does not use FAAB; one whose settings never loaded is unknown.
  const hasBalance = typeof currentBalance === 'number';
  const balanceUnavailable =
    !hasBalance &&
    balanceStatus !== 'loading' &&
    (typeof totalBudget === 'number' || balanceStatus === 'failed');
  const balanceLabel =
    balanceStatus === 'loading' && !hasBalance
      ? 'Loading…'
      : hasBalance
        ? `$${currentBalance}`
        : balanceUnavailable
          ? 'Unavailable'
          : 'Not used';
  const bidBlockedReason = hasBalance
    ? null
    : balanceStatus === 'loading'
      ? 'Loading your FAAB balance…'
      : balanceUnavailable
        ? 'Your FAAB balance is unavailable. Reload before bidding.'
        : null;

  const handleSelectPlayer = (playerId: string | null) => {
    setSelectedPlayerId(playerId);
    setDropPlayerId('');
    setBidAmount(minimumBid);
    setSubmitError(null);
  };

  useEffect(() => {
    if (!initialPlayerId || selectedPlayerId === initialPlayerId) return;
    const player = availablePlayers.find((candidate) => candidate.id === initialPlayerId);
    if (!player) return;

    setSelectedPlayerId(initialPlayerId);
    setSearchTerm(player.name);
    setDropPlayerId('');
    setBidAmount(minimumBid);
  }, [availablePlayers, initialPlayerId, minimumBid, selectedPlayerId]);

  const handleSubmitClaim = async (player: PlayerOption) => {
    const dropPlayerName = rosterDropOptions.find((option) => option.id === dropPlayerId)?.name;
    const balanceAfterBid = typeof currentBalance === 'number' ? currentBalance - bidAmount : null;
    const confirmed = await confirm({
      title: `Bid $${bidAmount} on ${player.name}?`,
      description: [
        dropPlayerName
          ? `${dropPlayerName} will be dropped if the claim succeeds.`
          : 'No player will be dropped.',
        balanceAfterBid === null ? null : `FAAB left after this bid: $${balanceAfterBid}.`,
        'Claims are processed automatically at 6 am Melbourne time.',
      ]
        .filter(Boolean)
        .join(' '),
      confirmLabel: 'Place bid',
    });
    if (!confirmed || !onSubmitClaim) return;

    setSubmitting(true);
    setSubmitError(null);
    setConfirmation(null);
    let result: WaiverClaimSubmitResult;
    try {
      result = await onSubmitClaim({
        playerId: player.id,
        playerName: player.name,
        playerPosition: player.position || '',
        playerTeam: readPlayerTeam(player),
        action: 'add',
        dropPlayerId: dropPlayerId || undefined,
        dropPlayerName,
        bidAmount,
        priority: userClaims.length + 1,
        status: 'pending',
        submittedAt: new Date(),
        userId: '',
        userName: 'You',
      });
    } catch {
      result = { ok: false, error: 'Failed to submit waiver claim' };
    } finally {
      setSubmitting(false);
    }

    if (!result.ok) {
      setSubmitError(result.error);
      return;
    }
    const stored = result.claim;
    setConfirmation(
      [
        `Claim stored: ${stored.playerName}`,
        typeof stored.bidAmount === 'number' ? `, bid $${stored.bidAmount}` : '',
        stored.dropPlayerName ? `, drop ${stored.dropPlayerName}` : '',
        '.',
      ].join('')
    );
    handleSelectPlayer(null);
  };

  return (
    <div className="space-y-5">
      <WaiverOverview />

      <section className="border border-border bg-card text-card-foreground">
        <div className="flex flex-col gap-4 border-b border-border px-4 py-4 sm:px-5 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-foreground">Waiver Wire</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {userTeamName
                ? `${userTeamName} can claim available free agents.`
                : 'Claim available free agents.'}
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
            <div className="rounded-md border border-border bg-background px-3 py-2">
              <div className="text-xs font-medium text-muted-foreground">FAAB Remaining</div>
              <div className="mt-1 font-semibold text-foreground">{balanceLabel}</div>
            </div>
            <div className="rounded-md border border-border bg-background px-3 py-2">
              <div className="text-xs font-medium text-muted-foreground">Pending</div>
              <div className="mt-1 font-semibold text-foreground">${pendingBids}</div>
            </div>
            <div className="rounded-md border border-border bg-background px-3 py-2">
              <div className="text-xs font-medium text-muted-foreground">Pool</div>
              <div className="mt-1 font-semibold text-foreground">{availablePlayers.length}</div>
            </div>
          </div>
        </div>

        {confirmation && (
          <p
            role="status"
            className="border-b border-border bg-success-soft px-4 py-3 text-sm font-medium text-success sm:px-5"
          >
            {confirmation}
          </p>
        )}

        <WaiverToolbar
          searchTerm={searchTerm}
          positionFilter={positionFilter}
          sortBy={sortBy}
          availablePositions={availablePositions}
          filteredCount={filteredPlayers.length}
          totalCount={availablePlayers.length}
          onSearchChange={setSearchTerm}
          onPositionFilterChange={setPositionFilter}
          onSortChange={setSortBy}
        />

        {filteredPlayers.length === 0 ? (
          <div className="p-4">
            <EmptyWaiverTable />
          </div>
        ) : (
          <WaiverPlayerTable
            players={filteredPlayers}
            visibleCategories={visibleCategories}
            selectedPlayerId={selectedPlayer?.id ?? null}
            bidAmount={bidAmount}
            dropPlayerId={dropPlayerId}
            minimumBid={minimumBid}
            rosterDropOptions={rosterDropOptions}
            submitting={submitting}
            submitError={submitError}
            bidBlockedReason={bidBlockedReason}
            onSelectPlayer={handleSelectPlayer}
            onBidChange={setBidAmount}
            onDropChange={setDropPlayerId}
            onSubmitClaim={onSubmitClaim ? (player) => void handleSubmitClaim(player) : undefined}
          />
        )}

        {hasMorePlayers && (
          <div className="border-t border-border px-4 py-4 sm:px-5">
            <button
              type="button"
              onClick={onLoadMorePlayers}
              disabled={loadingMorePlayers}
              className={buttonStyles()}
            >
              {loadingMorePlayers ? 'Loading more...' : 'Load more free agents'}
            </button>
          </div>
        )}
      </section>

      <div className="grid gap-4 xl:grid-cols-2">
        <MyClaimsPanel claims={userClaims} timeZone={timeZone} onCancelClaim={onCancelClaim} />
        <ActivityPanel activityItems={activityItems} timeZone={timeZone} />
      </div>
      {confirmDialog}
    </div>
  );
}
