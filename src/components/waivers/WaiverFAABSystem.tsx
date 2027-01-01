'use client';

import React, { useEffect, useRef, useState } from 'react';

import { Spinner } from '@/components/ui/Spinner';
import { alertStyles, buttonStyles } from '@/components/ui/controlStyles';
import { useIsPhone } from '@/hooks/useIsPhone';
import { REAL_DATA_NINE_CATEGORY_PRESET } from '@/types/fantasyCategories';
import type {
  WaiverClaimSubmitResult,
  WaiverFAABSystemProps,
  WaiverNoLosersClub,
} from './waiverHelpers';
import {
  ActivityPanel,
  EmptyWaiverTable,
  WaiverOverview,
  WaiverSearchFailure,
  WaiverToolbar,
} from './WaiverPanels';
import { WaiverPlayerTable } from './WaiverPlayerTable';
import { WaiverWireHeader } from './WaiverWireHeader';
import { MyClaimsPanel } from './MyClaimsPanel';
import { useWaiverClaimForm } from './useWaiverClaimForm';

export type { WaiverClaimSubmitResult, WaiverNoLosersClub };

/** Rows a phone shows at a time; wider screens scroll every loaded row in the table. */
const PHONE_PAGE_SIZE = 25;

export default function WaiverFAABSystem({
  budget,
  playerPool,
  userClaims = [],
  activityItems = [],
  actions,
  closed = false,
  timeZone,
}: WaiverFAABSystemProps): React.JSX.Element {
  const {
    currentBalance,
    pendingBids = 0,
    pendingClaimsCount,
    totalBudget,
    waiverSystem,
    waiverPriority,
    balanceStatus = 'loaded',
    userTeamName,
    minimumBid = 1,
  } = budget ?? {};
  const {
    availablePlayers = [],
    rosterDropOptions = [],
    selectedCategories = [...REAL_DATA_NINE_CATEGORY_PRESET],
    categoryDirections,
    teamCategoryProfile,
    onLoadMorePlayers,
    loadingMorePlayers,
    hasMorePlayers,
    initialPlayerId,
    initialPosition,
    matchingTotal,
    poolSize,
    positions,
    onSearchPlayers,
    searchStatus = 'idle',
    onRetrySearch,
  } = playerPool ?? {};
  const { onSubmitClaim, onAddFreeAgent, onCancelClaim, onUpdateClaims } = actions ?? {};
  const {
    confirmDialog,
    searchTerm,
    setSearchTerm,
    positionFilter,
    setPositionFilter,
    availabilityFilter,
    setAvailabilityFilter,
    minGames,
    setMinGames,
    sortBy,
    sortDir,
    setSortBy,
    handleSortColumn,
    focusCategories,
    weakCategories,
    isTargetingWeakCategories,
    handleToggleFocusCategory,
    handleToggleWeakCategories,
    handleClearFocusCategories,
    visibleCategories,
    availablePositions,
    filteredPlayers,
    selectedPlayer,
    dropPlayerId,
    setDropPlayerId,
    bidAmount,
    handleBidChange,
    submitting,
    submitError,
    confirmation,
    clearConfirmation,
    isFaab,
    balanceLabel,
    bidBlockedReason,
    handleSelectPlayer,
    handleSubmitClaim,
    handleAddFreeAgent,
  } = useWaiverClaimForm({
    availablePlayers,
    rosterDropOptions,
    selectedCategories,
    categoryDirections,
    teamCategoryProfile,
    minimumBid,
    pendingBids,
    onSubmitClaim,
    onAddFreeAgent,
    currentBalance,
    totalBudget,
    waiverSystem,
    waiverPriority,
    balanceStatus,
    initialPlayerId,
    initialPosition,
    positions,
    onSearchPlayers,
    timeZone,
  });

  const isPhone = useIsPhone();
  const [phoneRows, setPhoneRows] = useState(PHONE_PAGE_SIZE);
  useEffect(
    () => setPhoneRows(PHONE_PAGE_SIZE),
    [searchTerm, positionFilter, availabilityFilter, minGames, sortBy, sortDir, focusCategories]
  );
  const showMorePhoneRows = () => setPhoneRows((rows) => rows + PHONE_PAGE_SIZE);
  const shownPlayers = isPhone
    ? filteredPlayers.filter(
        (player, index) => index < phoneRows || player.id === selectedPlayer?.id
      )
    : filteredPlayers;
  const nextPhoneRows = Math.min(PHONE_PAGE_SIZE, filteredPlayers.length - shownPlayers.length);

  // The claim form can be many rows below the line that says what happened.
  const confirmationRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (!confirmation) return;
    // The button that was pressed has gone with its form, and would take focus with it.
    confirmationRef.current?.focus({ preventScroll: true });
    if (isPhone) confirmationRef.current?.scrollIntoView({ block: 'center' });
  }, [confirmation, isPhone]);

  const activePendingClaimsCount =
    pendingClaimsCount ?? userClaims.filter((claim) => claim.status === 'pending').length;

  const hasActiveFilters =
    searchTerm.trim().length > 0 ||
    positionFilter !== 'ALL' ||
    availabilityFilter !== 'ALL' ||
    minGames > 0 ||
    focusCategories.length > 0;
  const handleClearFilters = () => {
    setSearchTerm('');
    setPositionFilter('ALL');
    setAvailabilityFilter('ALL');
    setMinGames(0);
    handleClearFocusCategories();
  };

  return (
    <div className="space-y-5">
      {balanceStatus === 'loaded' && <WaiverOverview isFaab={isFaab} />}

      <section className="border border-border bg-card text-card-foreground">
        <WaiverWireHeader
          userTeamName={userTeamName}
          isFaab={isFaab}
          balanceStatus={balanceStatus}
          balanceLabel={balanceLabel}
          pendingBids={pendingBids}
          pendingClaimsCount={activePendingClaimsCount}
          waiverPriority={waiverPriority}
          poolSize={
            poolSize ?? (availablePlayers.length || (balanceStatus === 'loaded' ? 0 : null))
          }
          closed={closed}
        />

        {confirmation && (
          <p
            ref={confirmationRef}
            role="status"
            tabIndex={-1}
            className={alertStyles({
              tone: 'success',
              className: 'border-x-0 border-t-0 px-4 py-3 text-sm font-medium max-md:px-3 md:px-5',
            })}
          >
            {confirmation}
          </p>
        )}

        <WaiverToolbar
          searchTerm={searchTerm}
          positionFilter={positionFilter}
          availabilityFilter={availabilityFilter}
          minGames={minGames}
          sortBy={sortBy}
          availablePositions={availablePositions}
          visibleCategories={visibleCategories}
          focusCategories={focusCategories}
          weakCategories={weakCategories}
          teamCategoryProfile={teamCategoryProfile}
          isTargetingWeakCategories={isTargetingWeakCategories}
          filteredCount={shownPlayers.length}
          totalCount={searchStatus === 'idle' ? (matchingTotal ?? availablePlayers.length) : null}
          loading={searchStatus === 'searching'}
          onSearchChange={setSearchTerm}
          onPositionFilterChange={setPositionFilter}
          onAvailabilityFilterChange={setAvailabilityFilter}
          onMinGamesChange={setMinGames}
          onSortChange={setSortBy}
          onToggleFocusCategory={handleToggleFocusCategory}
          onToggleWeakCategories={handleToggleWeakCategories}
          onClearFocusCategories={handleClearFocusCategories}
        />

        {searchStatus === 'failed' && <WaiverSearchFailure onRetry={onRetrySearch} />}

        {filteredPlayers.length > 0 ? (
          <WaiverPlayerTable
            players={shownPlayers}
            visibleCategories={visibleCategories}
            categoryDirections={categoryDirections}
            focusCategories={focusCategories}
            sortBy={sortBy}
            sortDir={sortDir}
            onSortColumn={handleSortColumn}
            selectedPlayerId={selectedPlayer?.id ?? null}
            isFaab={isFaab}
            bidAmount={bidAmount}
            dropPlayerId={dropPlayerId}
            minimumBid={minimumBid}
            rosterDropOptions={rosterDropOptions}
            submitting={submitting}
            submitError={submitError}
            bidBlockedReason={bidBlockedReason}
            onSelectPlayer={handleSelectPlayer}
            onBidChange={handleBidChange}
            onDropChange={setDropPlayerId}
            onSubmitClaim={onSubmitClaim ? (player) => void handleSubmitClaim(player) : undefined}
            onAddFreeAgent={
              onAddFreeAgent ? (player) => void handleAddFreeAgent(player) : undefined
            }
            closed={closed}
          />
        ) : searchStatus === 'searching' ? (
          <div className="flex justify-center p-8">
            <Spinner label="Searching free agents" />
          </div>
        ) : searchStatus === 'failed' ? null : (
          <div className="p-4">
            <EmptyWaiverTable
              hasActiveFilters={hasActiveFilters}
              onClearFilters={handleClearFilters}
            />
          </div>
        )}

        {nextPhoneRows > 0 ? (
          <div className="border-t border-border p-3">
            <button
              type="button"
              onClick={showMorePhoneRows}
              className={buttonStyles({ className: 'w-full' })}
            >
              Show {nextPhoneRows} more {nextPhoneRows === 1 ? 'player' : 'players'}
            </button>
          </div>
        ) : hasMorePlayers ? (
          <div className="border-t border-border px-4 py-4 max-md:p-3 md:px-5">
            <button
              type="button"
              onClick={() => {
                showMorePhoneRows();
                onLoadMorePlayers?.();
              }}
              disabled={loadingMorePlayers}
              className={buttonStyles({ className: 'max-md:w-full' })}
            >
              {loadingMorePlayers ? 'Loading more...' : 'Load more free agents'}
            </button>
          </div>
        ) : null}
      </section>

      <div className="grid gap-4 xl:grid-cols-2">
        <MyClaimsPanel
          claims={userClaims}
          rosterDropOptions={rosterDropOptions}
          isFaab={isFaab}
          timeZone={timeZone}
          onCancelClaim={
            onCancelClaim
              ? (claimId) => {
                  clearConfirmation();
                  return onCancelClaim(claimId);
                }
              : undefined
          }
          onUpdateClaims={onUpdateClaims}
        />
        <ActivityPanel activityItems={activityItems} timeZone={timeZone} />
      </div>
      {confirmDialog}
    </div>
  );
}
