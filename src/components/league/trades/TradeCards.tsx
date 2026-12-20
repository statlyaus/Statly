'use client';

import type {
  LeagueTradeDto,
  TradeActionName,
  TradeRulesDto,
  TradeTeamDto,
} from '@/server/leagues/trades/tradeContracts';
import type { LeaguePlayerStatDatasetDto } from '@/types/leaguePlayerStats';
import { useState } from 'react';

import { EmptyState } from '@/components/ui/EmptyState';

import { TradeOfferCard } from './TradeOfferCard';

interface TradeCardsProps {
  leagueId: string;
  trades: LeagueTradeDto[];
  teams: TradeTeamDto[];
  playerStats: LeaguePlayerStatDatasetDto;
  rules: TradeRulesDto;
  pendingTradeId?: string | null;
  onAction: (trade: LeagueTradeDto, action: Exclude<TradeActionName, 'counter'>) => void;
  onCounter: (trade: LeagueTradeDto) => void;
}

export function TradeCards({
  leagueId,
  trades,
  teams,
  playerStats,
  rules,
  pendingTradeId,
  onAction,
  onCounter,
}: TradeCardsProps): React.JSX.Element {
  const [expandedTradeId, setExpandedTradeId] = useState<string | null>(
    () => trades[0]?.id ?? null
  );

  if (trades.length === 0) {
    return (
      <EmptyState
        message="No offers. Offers you send or receive show here."
        className="border border-border bg-card"
      />
    );
  }

  return (
    <div className="divide-y divide-border overflow-hidden border border-border bg-card">
      {trades.map((trade) => (
        <TradeOfferCard
          key={trade.id}
          leagueId={leagueId}
          trade={trade}
          teams={teams}
          playerStats={playerStats}
          rules={rules}
          isExpanded={expandedTradeId === trade.id}
          isPending={pendingTradeId === trade.id}
          onExpandedChange={() =>
            setExpandedTradeId((currentId) => (currentId === trade.id ? null : trade.id))
          }
          onAction={onAction}
          onCounter={onCounter}
        />
      ))}
    </div>
  );
}
