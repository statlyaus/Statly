'use client';

import { OverviewCard, OverviewLoadFailure } from './OverviewCards';
import type { LeagueOverviewPanelProps } from './overviewSnapshot';

/** The offers waiting on a trade, with the way into the trade centre. */
export function TradeOffersCard({
  id = 'overview-trades-heading',
  tradeDigest,
  onRetryTrades,
  retryingTrades,
  onNavigate,
}: Pick<
  LeagueOverviewPanelProps,
  'tradeDigest' | 'onRetryTrades' | 'retryingTrades' | 'onNavigate'
> & { id?: string }): React.JSX.Element {
  return (
    <OverviewCard
      id={id}
      title="Trade offers"
      action={{ label: 'Trade centre', onClick: () => onNavigate('trades') }}
    >
      {!tradeDigest ? (
        <OverviewLoadFailure
          what="trade offers"
          onRetry={onRetryTrades}
          retrying={retryingTrades}
        />
      ) : tradeDigest.recent.length > 0 ? (
        <ul className="divide-y divide-border">
          {tradeDigest.recent.map((trade) => (
            <li key={trade.id} className="px-4 py-2.5">
              <p className="text-sm font-semibold text-foreground">{trade.teamNames.join(' ↔ ')}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {trade.playerNames.length > 0
                  ? trade.playerNames.join(', ')
                  : 'Player details available in trade centre'}
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-4 py-3 text-sm text-muted-foreground">No pending trade offers.</p>
      )}
    </OverviewCard>
  );
}

/** The coach's FAAB balance or place in the waiver order, and the claims they have waiting. */
export function WaiverPositionCard({
  id = 'overview-waivers-heading',
  waiverPriorityIndex,
  waiverPriorityLabel,
  waiverPolicyLabel,
  waiverClaims,
  waiversStatus,
  faabBudget,
  faabRemaining,
  onRetryWaivers,
  onNavigate,
}: Pick<
  LeagueOverviewPanelProps,
  | 'waiverPriorityIndex'
  | 'waiverPriorityLabel'
  | 'waiverPolicyLabel'
  | 'waiverClaims'
  | 'waiversStatus'
  | 'faabRemaining'
  | 'onRetryWaivers'
  | 'onNavigate'
> & { id?: string; faabBudget: number | null }): React.JSX.Element {
  return (
    <OverviewCard
      id={id}
      title={faabBudget ? 'FAAB balance' : 'Waiver position'}
      action={{ label: 'Waivers', onClick: () => onNavigate('waivers') }}
    >
      <div className="px-4 py-3">
        <p className="font-display text-xl font-bold leading-tight text-foreground">
          {faabBudget
            ? faabRemaining === undefined
              ? `$${faabBudget} season budget`
              : `$${faabRemaining} of $${faabBudget} left`
            : waiverPriorityIndex >= 0
              ? waiverPriorityLabel
              : 'Waiver order pending'}
        </p>
        {faabBudget ? (
          <p className="text-xs text-muted-foreground">
            FAAB bidding
            {waiverPriorityIndex >= 0 ? `. ${waiverPriorityLabel} settles tied bids` : ''}
          </p>
        ) : (
          <p className="text-xs capitalize text-muted-foreground">
            {waiverPolicyLabel} waiver order
          </p>
        )}
      </div>
      {waiversStatus === 'loading' ? (
        <p className="border-t border-border px-4 py-3 text-sm text-muted-foreground">
          Checking waiver bids...
        </p>
      ) : waiversStatus === 'error' ? (
        <div className="border-t border-border">
          <OverviewLoadFailure what="waiver bids" onRetry={onRetryWaivers} />
        </div>
      ) : waiverClaims.length > 0 ? (
        <ul className="divide-y divide-border border-t border-border">
          {waiverClaims.map((claim) => (
            <li key={claim.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
              <span className="min-w-0 truncate text-sm font-semibold text-foreground max-md:whitespace-normal max-md:break-words">
                {claim.playerName}
              </span>
              <span className="shrink-0 text-xs font-semibold tabular-nums text-muted-foreground">
                {typeof claim.bidAmount === 'number' ? `$${claim.bidAmount}` : 'Claim'}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="border-t border-border px-4 py-3 text-sm text-muted-foreground">
          {faabBudget || waiverPriorityIndex >= 0
            ? 'No pending waiver bids.'
            : 'Your position will appear when the order is set.'}
        </p>
      )}
    </OverviewCard>
  );
}
