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

/** No route answers one trade, so it is looked up in the lists: the open ones first, then history. */
export async function fetchTrade(
  leagueId: string,
  tradeId: string,
  signal: AbortSignal
): Promise<TradeThread> {
  const find = (page: TradesSnapshot) => page.trades.find((trade) => trade.id === tradeId);
  const open = await Promise.all(
    (['inbox', 'sent', 'review'] as const).map((view) => fetchTrades(leagueId, view, null, signal))
  );
  for (const page of open) {
    const trade = find(page);
    if (trade) return { trade, league: page };
  }
  let cursor: string | null = null;
  for (;;) {
    const page: TradesSnapshot = await fetchTrades(leagueId, 'history', cursor, signal);
    const trade = find(page);
    if (trade || !page.nextCursor) return { trade: trade ?? null, league: page };
    cursor = page.nextCursor;
  }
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
