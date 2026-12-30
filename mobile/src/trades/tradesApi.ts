import { randomUUID } from 'expo-crypto';
import { useRef } from 'react';

import type { TradeView } from '@/lib/trades/tradeViews';

import { api } from '~/api/client';

import type { Trade, TradeAction, TradeAnswer, TradesSnapshot } from './tradesTypes';

const trades = (leagueId: string) => `/api/leagues/${encodeURIComponent(leagueId)}/trades`;

export const tradeKeys = {
  view: (leagueId: string, view: TradeView) => ['trades', leagueId, 'view', view] as const,
  /** Teams, rosters and rules for a new offer. */
  desk: (leagueId: string) => ['trades', leagueId, 'desk'] as const,
  trade: (leagueId: string, tradeId: string) => ['trades', leagueId, 'trade', tradeId] as const,
};

export function fetchTrades(
  leagueId: string,
  view: TradeView,
  cursor: string | null,
  signal: AbortSignal
) {
  const query = new URLSearchParams({ view, pageSize: '50' });
  if (cursor) query.set('cursor', cursor);
  return api<TradesSnapshot>(`${trades(leagueId)}?${query}`, { signal });
}

export interface TradeThread {
  /** Null when you cannot see a trade with that id. */
  trade: Trade | null;
  league: TradesSnapshot;
}

/** An older server ignores `tradeId` and answers with a list, so the trade is matched by its id. */
export async function fetchTrade(
  leagueId: string,
  tradeId: string,
  signal: AbortSignal
): Promise<TradeThread> {
  const query = new URLSearchParams({ tradeId });
  const league = await api<TradesSnapshot>(`${trades(leagueId)}?${query}`, { signal });
  return { trade: league.trades.find((trade) => trade.id === tradeId) ?? null, league };
}

export interface OfferPlayers {
  sendingPlayerIds: string[];
  receivingPlayerIds: string[];
  message?: string;
}

export function proposeTrade(
  leagueId: string,
  body: OfferPlayers & { recipientMemberId: string; idempotencyKey: string }
) {
  return api<TradeAnswer>(trades(leagueId), { method: 'POST', body });
}

export type TradeActionInput = { expectedVersion: number } & (
  | { action: Exclude<TradeAction, 'reject' | 'counter'> }
  | { action: 'reject'; reason: string }
  | ({ action: 'counter' } & OfferPlayers)
);

export function answerTrade(
  leagueId: string,
  tradeId: string,
  body: TradeActionInput & { idempotencyKey: string }
) {
  return api<TradeAnswer>(`${trades(leagueId)}/${encodeURIComponent(tradeId)}/actions`, {
    method: 'POST',
    body,
  });
}

/**
 * One key per intent: sending the same thing again after a dropped connection reuses its key, so the
 * server does it once. Changing anything makes a new key.
 */
export function useIdempotencyKey(): (intent: unknown) => string {
  const last = useRef({ content: '', key: '' });
  return (intent) => {
    const content = JSON.stringify(intent);
    if (last.current.content !== content) last.current = { content, key: randomUUID() };
    return last.current.key;
  };
}
