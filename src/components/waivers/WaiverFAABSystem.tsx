'use client';

import React from 'react';

import { Spinner } from '@/components/ui/Spinner';
import { alertStyles, buttonStyles } from '@/components/ui/controlStyles';
import { REAL_DATA_NINE_CATEGORY_PRESET } from '@/types/fantasyCategories';
import type {
  WaiverClaimSubmitResult,
  WaiverFAABSystemProps,
  WaiverNoLosersClub,
} from './waiverHelpers';
import {
  ActivityPanel,
  EmptyWaiverTable,
  MyClaimsPanel,
  WaiverOverview,
  WaiverSearchFailure,
  WaiverToolbar,
} from './WaiverPanels';
import { WaiverPlayerTable } from './WaiverPlayerTable';
import { WaiverWireHeader } from './WaiverWireHeader';
import { useWaiverClaimForm } from './useWaiverClaimForm';

export type { WaiverClaimSubmitResult, WaiverNoLosersClub };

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
    onLoadMorePlayers,
    loadingMorePlayers,
    hasMorePlayers,
    initialPlayerId,
    matchingTotal,
    poolSize,
    positions,
    onSearchPlayers,
    searchStatus = 'idle',
    onRetrySearch,
  } = playerPool ?? {};
  const { onSubmitClaim, onAddFreeAgent, onCancelClaim } = actions ?? {};
  const {
    confirmDialog,
    searchTerm,
    setSearchTerm,
    positionFilter,
    setPositionFilter,
    sortBy,
    setSortBy,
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
    isFaab,
    balanceLabel,
    bidBlockedReason,
    handleSelectPlayer,
    handleSubmitClaim,
    handleAddFreeAgent,
    handleCancelClaim,
  } = useWaiverClaimForm({
    userClaims,
    availablePlayers,
    rosterDropOptions,
    selectedCategories,
    minimumBid,
    pendingBids,
    onSubmitClaim,
    onAddFreeAgent,
    onCancelClaim,
    currentBalance,
    totalBudget,
    waiverSystem,
    waiverPriority,
    balanceStatus,
    initialPlayerId,
    positions,
    onSearchPlayers,
    timeZone,
  });

  const activePendingClaimsCount =
    pendingClaimsCount ?? userClaims.filter((claim) => claim.status === 'pending').length;

  const hasActiveFilters = searchTerm.trim().length > 0 || positionFilter !== 'ALL';
  const handleClearFilters = () => {
    setSearchTerm('');
    setPositionFilter('ALL');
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
            role="status"
            className={alertStyles({
              tone: 'success',
              className: 'border-x-0 border-t-0 px-4 py-3 text-sm font-medium sm:px-5',
            })}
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
          totalCount={searchStatus === 'idle' ? (matchingTotal ?? availablePlayers.length) : null}
          loading={searchStatus === 'searching'}
          onSearchChange={setSearchTerm}
          onPositionFilterChange={setPositionFilter}
          onSortChange={setSortBy}
        />

        {searchStatus === 'failed' && <WaiverSearchFailure onRetry={onRetrySearch} />}

        {filteredPlayers.length > 0 ? (
          <WaiverPlayerTable
            players={filteredPlayers}
            visibleCategories={visibleCategories}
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
        <MyClaimsPanel
          claims={userClaims}
          timeZone={timeZone}
          onCancelClaim={onCancelClaim ? (claimId) => void handleCancelClaim(claimId) : undefined}
        />
        <ActivityPanel activityItems={activityItems} timeZone={timeZone} />
      </div>
      {confirmDialog}
    </div>
  );
}
