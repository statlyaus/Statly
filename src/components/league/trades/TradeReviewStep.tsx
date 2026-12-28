'use client';

import { useId, useState } from 'react';
import type React from 'react';

import { DisclosureChevron } from '@/components/ui/Disclosure';
import { fieldStyles, focusOutline } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';
import type {
  TradePlayerDto,
  TradeRulesDto,
  TradeTeamDto,
} from '@/server/leagues/trades/tradeContracts';
import type { FantasyCategoryKey } from '@/types/fantasyCategories';
import type { LeaguePlayerStatDatasetDto } from '@/types/leaguePlayerStats';

import { TradeComparisonTable } from './TradeComparisonTable';
import { TradeSendCheckpoint, type TradeComposerMode } from './TradeSendCheckpoint';
import { TradeSquadImpact, TradeVerdictHeadline } from './TradeVerdictStrip';
import type { RankableTradeTeam } from './tradeComparison';
import { buildTradeVerdict, squadPositionImpact } from './tradeVerdict';

export interface TradeReviewStepProps {
  viewerTeam: TradeTeamDto;
  partnerTeam: TradeTeamDto;
  sendingPlayers: TradePlayerDto[];
  receivingPlayers: TradePlayerDto[];
  sendingPlayerIds: string[];
  receivingPlayerIds: string[];
  message: string;
  rules: TradeRulesDto;
  mode: TradeComposerMode;
  playerStats: LeaguePlayerStatDatasetDto;
  teams?: readonly RankableTradeTeam[];
  isSubmitting: boolean;
  error?: string | null;
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  onMessageChange(message: string): void;
  onBack(): void;
  onSubmit(): void;
}

/**
 * The confirm step, in the trade panel: who moves, the verdict, what it does to your squad, a
 * message, the terms and Send. The full numbers stay one tap away.
 */
export function TradeReviewStep({
  viewerTeam,
  partnerTeam,
  sendingPlayers,
  receivingPlayers,
  sendingPlayerIds,
  receivingPlayerIds,
  message,
  rules,
  mode,
  playerStats,
  teams,
  isSubmitting,
  error,
  headingRef,
  onMessageChange,
  onBack,
  onSubmit,
}: TradeReviewStepProps): React.JSX.Element {
  const messageId = useId();
  const breakdownId = useId();
  const messageHelpId = `${messageId}-help`;
  const messageCountId = `${messageId}-count`;
  const [showBreakdown, setShowBreakdown] = useState(false);
  const [puntedCategories, setPuntedCategories] = useState<FantasyCategoryKey[]>([]);
  const verdict = buildTradeVerdict(sendingPlayerIds, receivingPlayerIds, playerStats, {
    puntedCategories,
  });

  function togglePunt(category: FantasyCategoryKey): void {
    setPuntedCategories((current) =>
      current.includes(category)
        ? current.filter((item) => item !== category)
        : [...current, category]
    );
  }

  return (
    <section aria-label="Confirm trade" className="min-w-0">
      <TradeSendCheckpoint
        recipientTeamName={partnerTeam.teamName}
        sendingPlayers={sendingPlayers}
        receivingPlayers={receivingPlayers}
        rules={rules}
        mode={mode}
        isSubmitting={isSubmitting}
        error={error}
        headingRef={headingRef}
        onBack={onBack}
        onSubmit={onSubmit}
      >
        <div>
          <TradeVerdictHeadline verdict={verdict} />
          {verdict.unevenDealNote ? (
            <p className="mt-1 text-xs text-muted-foreground">{verdict.unevenDealNote}</p>
          ) : null}
        </div>
        <TradeSquadImpact
          changes={squadPositionImpact(viewerTeam.players, sendingPlayers, receivingPlayers)}
        />
        <div>
          <label htmlFor={messageId} className="text-sm font-semibold text-foreground">
            Note (optional)
          </label>
          <textarea
            id={messageId}
            value={message}
            maxLength={1000}
            rows={3}
            disabled={isSubmitting}
            aria-describedby={`${messageHelpId} ${messageCountId}`}
            onFocus={(event) => {
              if (typeof event.currentTarget.scrollIntoView === 'function') {
                event.currentTarget.scrollIntoView({ block: 'nearest' });
              }
            }}
            onChange={(event) => onMessageChange(event.target.value)}
            className={cn(fieldStyles({ size: 'area' }), 'mt-1.5 resize-y')}
          />
          <div className="mt-1 flex justify-between gap-3 text-xs text-muted-foreground">
            <p id={messageHelpId}>They’ll see this with the offer.</p>
            <p id={messageCountId} className="shrink-0 tabular-nums">
              {message.length} / 1000
            </p>
          </div>
        </div>
      </TradeSendCheckpoint>

      <div className="border-t border-border px-4 py-2">
        <button
          type="button"
          aria-expanded={showBreakdown}
          aria-controls={breakdownId}
          onClick={() => setShowBreakdown((current) => !current)}
          className={cn(
            'inline-flex min-h-11 items-center gap-1.5 rounded-cut px-1 text-sm font-semibold text-foreground hover:bg-accent',
            focusOutline
          )}
        >
          <DisclosureChevron open={showBreakdown} />
          All categories
        </button>
        {showBreakdown ? (
          <div id={breakdownId} className="mt-2 pb-2">
            <TradeComparisonTable
              sendingTeamName={viewerTeam.teamName}
              receivingTeamName={partnerTeam.teamName}
              sendingPlayerIds={sendingPlayerIds}
              receivingPlayerIds={receivingPlayerIds}
              playerStats={playerStats}
              headingLevel={5}
              teams={teams}
              puntedCategories={puntedCategories}
              onTogglePunt={togglePunt}
              onResetPunts={() => setPuntedCategories([])}
            />
          </div>
        ) : null}
      </div>
    </section>
  );
}
