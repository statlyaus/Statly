'use client';

import { ChevronDown } from 'lucide-react';
import { useId } from 'react';
import type React from 'react';

import { TeamMark } from '@/components/scores/MatchupScore';
import { EmptyState } from '@/components/ui/EmptyState';
import { alertStyles, buttonStyles, fieldStyles } from '@/components/ui/controlStyles';
import { useVisualViewport } from '@/hooks/useVisualViewport';
import { cn } from '@/lib/utils';
import type { TradeRulesDto, TradeTeamDto } from '@/server/leagues/trades/tradeContracts';
import type { LeaguePlayerStatDatasetDto } from '@/types/leaguePlayerStats';

import { TradeReviewStep } from './TradeReviewStep';
import { getTradeRulesForOffer } from './tradeRulePresentation';
import { TradeRosterWorkspace } from './TradeRosterWorkspace';
import { TradeBuildPanel } from './TradeBuildPanel';
import { squadPositionImpact } from './tradeVerdict';
import {
  useTradeComposerController,
  type TradeComposerSubmission,
} from './useTradeComposerController';

export type { TradeComposerSubmission };

interface TradeComposerProps {
  leagueId?: string;
  teams: TradeTeamDto[];
  rules: TradeRulesDto;
  playerStats: LeaguePlayerStatDatasetDto;
  /** The most players a squad can hold. */
  rosterCapacity: number;
  initialPartnerMemberId?: string | null;
  initialPlayerId?: string | null;
  counterPartnerMemberId?: string | null;
  counterSendingPlayerIds?: readonly string[];
  counterReceivingPlayerIds?: readonly string[];
  isSubmitting: boolean;
  error?: string | null;
  onSubmit: (submission: TradeComposerSubmission) => Promise<boolean>;
  onCancelCounter?: () => void;
  /** The page's h3 ("New trade" / "Counteroffer"); the team picker sits beside it. */
  heading?: React.ReactNode;
  /** Trailing header content, such as Back to offers. */
  headerAction?: React.ReactNode;
}

export function TradeComposer({
  leagueId,
  teams,
  rules,
  playerStats,
  rosterCapacity,
  initialPartnerMemberId,
  initialPlayerId,
  counterPartnerMemberId,
  counterSendingPlayerIds,
  counterReceivingPlayerIds,
  isSubmitting,
  error,
  onSubmit,
  onCancelCounter,
  heading,
  headerAction,
}: TradeComposerProps): React.JSX.Element {
  const errorId = useId();
  const {
    viewerTeam,
    partners,
    isCounter,
    counterPartner,
    partner,
    composerState,
    dispatch,
    validSendingPlayerIds,
    validReceivingPlayerIds,
    selectionComplete,
    sendingPlayers,
    receivingPlayers,
    verdict,
    squadLimitProblem,
    validationError,
    setValidationError,
    sheetOpen,
    setSheetOpen,
    reviewHeadingRef,
    reviewButtonRef,
    showReview,
    returnToEdit,
    submitReview,
  } = useTradeComposerController({
    leagueId,
    teams,
    playerStats,
    rosterCapacity,
    initialPartnerMemberId,
    initialPlayerId,
    counterPartnerMemberId,
    counterSendingPlayerIds,
    counterReceivingPlayerIds,
    onSubmit,
  });
  const visualViewport = useVisualViewport(sheetOpen || composerState.step === 'review');

  if (!viewerTeam) {
    return (
      <div className="border border-border bg-muted p-4 text-sm text-muted-foreground">
        You need a roster before you can trade.
      </div>
    );
  }

  if (isCounter && !counterPartner) {
    return (
      <div
        className={alertStyles({
          tone: 'deadline',
          className: 'flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between',
        })}
      >
        <div role="alert">
          <p className="text-base font-bold text-foreground">Can’t counter this offer</p>
          <p className="mt-1 text-sm text-muted-foreground">
            The other team is no longer in the league.
          </p>
        </div>
        {onCancelCounter && (
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onCancelCounter}
            className={buttonStyles({ className: 'shrink-0' })}
          >
            Cancel counter
          </button>
        )}
      </div>
    );
  }

  if (partners.length === 0) {
    return (
      <EmptyState
        message="No other teams to trade with yet."
        className="border border-border bg-card"
      />
    );
  }

  const reviewing = composerState.step === 'review' && partner !== null;
  // A counteroffer always goes back to the team that made the offer, so the partner is text, not a menu.
  const fixedPartner = counterPartnerMemberId ? partner : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-border pb-3">
        <div className="order-1">{heading}</div>
        {fixedPartner ? (
          <p className="order-3 flex w-full min-w-0 items-center gap-2.5 text-base font-semibold text-foreground sm:order-2 sm:w-auto">
            <span className="text-lg font-normal text-muted-foreground">with</span>{' '}
            <TeamMark
              teamName={fixedPartner.teamName}
              logoUrl={fixedPartner.teamLogoUrl}
              logoFraming={fixedPartner.teamLogoFraming}
              size="sm"
            />
            <span className="truncate">{fixedPartner.teamName}</span>
          </p>
        ) : (
          <div className="order-3 flex w-full min-w-0 items-center gap-2.5 sm:order-2 sm:w-auto">
            <span aria-hidden="true" className="text-lg text-muted-foreground">
              with
            </span>
            <div className="relative min-w-0 flex-1 sm:flex-none">
              {partner ? (
                <span className="pointer-events-none absolute left-1.5 top-1/2 -translate-y-1/2">
                  <TeamMark
                    teamName={partner.teamName}
                    logoUrl={partner.teamLogoUrl}
                    logoFraming={partner.teamLogoFraming}
                    size="sm"
                  />
                </span>
              ) : null}
              <select
                aria-label="Trade with"
                value={composerState.partnerId}
                disabled={isSubmitting}
                onChange={(event) =>
                  dispatch({ type: 'selectPartner', partnerId: event.target.value })
                }
                className={cn(
                  fieldStyles(),
                  'w-full cursor-pointer appearance-none truncate pl-10 pr-9 text-base font-semibold sm:w-auto'
                )}
              >
                {partners.map((team) => (
                  <option key={team.memberId} value={team.memberId}>
                    {team.teamName}
                  </option>
                ))}
              </select>
              <ChevronDown
                aria-hidden="true"
                className="pointer-events-none absolute right-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              />
            </div>
          </div>
        )}
        <div className="order-2 ml-auto flex shrink-0 items-center gap-2 sm:order-3">
          {counterPartnerMemberId && onCancelCounter && (
            <button
              type="button"
              disabled={isSubmitting}
              onClick={onCancelCounter}
              className={buttonStyles({ className: 'shrink-0' })}
            >
              Cancel counter
            </button>
          )}
          {headerAction}
        </div>
      </div>

      <div
        data-trade-composer
        aria-describedby={validationError || error ? errorId : undefined}
        className="grid min-w-0 items-start gap-4 pb-32 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] lg:pb-0"
      >
        <div data-trade-composer-content className="min-w-0 space-y-4">
          {partner && (
            <TradeRosterWorkspace
              viewerTeam={viewerTeam}
              partnerTeam={partner}
              playerStats={playerStats}
              sendingPlayerIds={validSendingPlayerIds}
              receivingPlayerIds={validReceivingPlayerIds}
              activeRoster={composerState.activeRoster}
              disabled={isSubmitting || reviewing}
              onToggleSendingPlayer={(playerId) =>
                dispatch({ type: 'toggleSendingPlayer', playerId })
              }
              onToggleReceivingPlayer={(playerId) =>
                dispatch({ type: 'toggleReceivingPlayer', playerId })
              }
              onActiveRosterChange={(roster) => dispatch({ type: 'showRoster', roster })}
            />
          )}

          {!reviewing && (validationError || error) && (
            <p
              id={errorId}
              role="alert"
              className={alertStyles({
                tone: 'deadline',
                className: 'px-3 py-2 text-sm font-semibold',
              })}
            >
              {validationError ?? error}
            </p>
          )}
        </div>

        {/* The trade panel: a sticky side column on wide screens, a bottom sheet on phones. */}
        <aside
          aria-label={reviewing ? 'Confirm trade' : 'Your trade'}
          style={
            visualViewport.height !== null
              ? ({
                  '--vv-bottom': `${visualViewport.bottomInset}px`,
                  '--vv-max-h': `${Math.round(visualViewport.height * (reviewing ? 0.85 : 0.75))}px`,
                } as React.CSSProperties)
              : undefined
          }
          className={`fixed inset-x-0 bottom-0 max-lg:bottom-[max(var(--vv-bottom,0px),var(--phone-tab-bar))] z-30 flex flex-col overflow-hidden border-t border-border bg-card shadow-hard lg:sticky lg:top-20 lg:z-auto lg:max-h-[calc(100dvh-11rem)] lg:border lg:border-border lg:shadow-none ${
            reviewing
              ? 'max-h-[var(--vv-max-h,85dvh)] overflow-y-auto'
              : 'max-h-[var(--vv-max-h,75dvh)]'
          }`}
        >
          {reviewing && partner ? (
            <div className="min-h-0 flex-1 overflow-y-auto pb-20 lg:pb-0">
              <TradeReviewStep
                viewerTeam={viewerTeam}
                partnerTeam={partner}
                sendingPlayers={sendingPlayers}
                receivingPlayers={receivingPlayers}
                sendingPlayerIds={validSendingPlayerIds}
                receivingPlayerIds={validReceivingPlayerIds}
                message={composerState.message}
                rules={getTradeRulesForOffer(rules, {
                  commissionerIsParty:
                    Boolean(viewerTeam?.isCommissioner) || partner.isCommissioner,
                  eligibleVoters: teams.length - 2,
                })}
                mode={isCounter ? 'counteroffer' : 'proposal'}
                playerStats={playerStats}
                teams={teams}
                isSubmitting={isSubmitting}
                error={validationError ?? error}
                headingRef={reviewHeadingRef}
                onMessageChange={(message) => dispatch({ type: 'setMessage', message })}
                onBack={returnToEdit}
                onSubmit={() => void submitReview()}
              />
            </div>
          ) : (
            <TradeBuildPanel
              give={sendingPlayers}
              get={receivingPlayers}
              playerStats={playerStats}
              teams={teams}
              verdict={verdict}
              squadChanges={squadPositionImpact(
                viewerTeam.players,
                sendingPlayers,
                receivingPlayers
              )}
              selectionComplete={selectionComplete}
              problem={squadLimitProblem}
              disabled={isSubmitting}
              reviewButtonRef={reviewButtonRef}
              sheetOpen={sheetOpen}
              onToggleSheet={() => setSheetOpen((open) => !open)}
              onRemoveGive={(playerId) => dispatch({ type: 'toggleSendingPlayer', playerId })}
              onRemoveGet={(playerId) => dispatch({ type: 'toggleReceivingPlayer', playerId })}
              onClear={() => {
                setValidationError(null);
                dispatch({ type: 'clearSelections' });
              }}
              onReview={showReview}
            />
          )}
        </aside>
      </div>
    </div>
  );
}
