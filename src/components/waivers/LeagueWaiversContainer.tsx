'use client';

import React from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { Spinner } from '@/components/ui/Spinner';
import { alertStyles, buttonStyles } from '@/components/ui/controlStyles';
import WaiverFAABSystem from '@/components/waivers/WaiverFAABSystem';
import { ProcessDueClaims } from '@/components/waivers/ProcessDueClaims';
import { useLeagueWaivers, type LeagueWaiversProps } from '@/components/waivers/useLeagueWaivers';

export default function LeagueWaiversContainer({
  isCommissioner = false,
  ...props
}: LeagueWaiversProps & { isCommissioner?: boolean }): React.JSX.Element | null {
  const { user, loading } = useAuth();
  const effectiveUserId = user?.uid ?? props.currentUserId ?? null;
  const waivers = useLeagueWaivers(props, effectiveUserId);

  if (loading && !effectiveUserId) {
    return (
      <div className="flex justify-center py-12">
        <Spinner label="Loading waivers" />
      </div>
    );
  }

  if (!effectiveUserId) {
    return (
      <div
        className="border border-border bg-muted/30 p-4 text-sm text-muted-foreground"
        role="status"
      >
        Sign in to manage waiver claims for this league.
      </div>
    );
  }

  // Until a first answer arrives, empty lists would say there are no free agents and no claims.
  const nothingToShow =
    waivers.balanceStatus !== 'loaded' &&
    waivers.availablePlayers.length === 0 &&
    waivers.mappedClaims.length === 0;

  return (
    <>
      {waivers.waiverLoadError && (
        <div
          className={`mb-4 flex flex-col gap-3 p-3 text-sm sm:flex-row sm:items-center sm:justify-between ${alertStyles({ tone: 'error' })}`}
          role="alert"
        >
          <span>{waivers.waiverLoadError}</span>
          <button
            type="button"
            onClick={waivers.handleRetryWaiverSnapshot}
            disabled={waivers.retryingWaiverSnapshot}
            className={buttonStyles({ size: 'sm' })}
            aria-label="Retry waiver data"
          >
            {waivers.retryingWaiverSnapshot ? 'Retrying...' : 'Retry'}
          </button>
        </div>
      )}
      {waivers.submitError && (
        <div className={alertStyles({ tone: 'error', className: 'mb-4 p-3 text-sm' })} role="alert">
          {waivers.submitError}
        </div>
      )}
      {waivers.closedReason && (
        <p
          className={alertStyles({ tone: 'deadline', className: 'mb-4 p-4 text-sm' })}
          role="status"
        >
          {waivers.closedReason}
        </p>
      )}
      {!(nothingToShow && waivers.balanceStatus === 'failed') && (
        <WaiverFAABSystem
          budget={{
            currentBalance: waivers.remainingFAAB,
            pendingBids: waivers.pendingBids,
            pendingClaimsCount: waivers.pendingClaimsCount,
            totalBudget: waivers.totalBudget,
            waiverSystem: waivers.waiverSystem,
            waiverPriority: waivers.waiverPriority,
            balanceStatus: waivers.balanceStatus,
            userTeamName: waivers.userTeamName,
            minimumBid: waivers.minimumBid,
          }}
          playerPool={{
            availablePlayers: waivers.availablePlayers,
            rosterDropOptions: waivers.rosterDropOptions,
            selectedCategories: waivers.selectedCategories,
            ...(waivers.categoryDirections
              ? { categoryDirections: waivers.categoryDirections }
              : {}),
            ...(waivers.teamCategoryProfile
              ? { teamCategoryProfile: waivers.teamCategoryProfile }
              : {}),
            onLoadMorePlayers: waivers.hasMorePlayers
              ? () => {
                  void waivers.handleLoadMorePlayers();
                }
              : undefined,
            loadingMorePlayers: waivers.loadingMorePlayers,
            hasMorePlayers: waivers.hasMorePlayers,
            initialPlayerId: props.initialPlayerId,
            initialPosition: props.initialPosition,
            matchingTotal: waivers.playerPool?.total,
            poolSize: waivers.playerPool?.poolSize,
            positions: waivers.playerPool?.positions,
            onSearchPlayers: waivers.setPlayersQuery,
            searchStatus:
              nothingToShow && waivers.playersSearchStatus === 'idle'
                ? 'searching'
                : waivers.playersSearchStatus,
            onRetrySearch: waivers.retryPlayersSearch,
          }}
          userClaims={waivers.mappedClaims}
          activityItems={waivers.namedActivity}
          actions={{
            onSubmitClaim: waivers.handleSubmitClaim,
            onAddFreeAgent: waivers.handleAddFreeAgent,
            onCancelClaim: (claimId) => {
              void waivers.handleCancelClaim(claimId);
            },
          }}
          closed={Boolean(waivers.closedReason)}
          timeZone={props.timeZone}
        />
      )}

      {waivers.hasMoreActivity && (
        <div className="mt-4 flex justify-center">
          <button
            type="button"
            onClick={waivers.handleLoadMoreActivity}
            disabled={waivers.loadingMoreActivity}
            className={buttonStyles({ className: 'max-md:w-full' })}
          >
            {waivers.loadingMoreActivity ? 'Loading…' : 'Load older activity'}
          </button>
        </div>
      )}

      {isCommissioner && waivers.balanceStatus === 'loaded' && !waivers.closedReason && (
        <ProcessDueClaims
          leagueId={props.leagueId}
          userId={effectiveUserId}
          onProcessed={waivers.refreshAfterProcessing}
        />
      )}
    </>
  );
}
