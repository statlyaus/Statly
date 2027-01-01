import type { TradeActionName, TradeView } from '@/server/leagues/trades/tradeContracts';

export const VIEW_LABELS: Record<TradeView, string> = {
  inbox: 'Inbox',
  sent: 'Sent',
  history: 'History',
  review: 'Review',
};

export function createIdempotencyKey(action: string): string {
  const suffix =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return `trade:${action}:${suffix}`;
}

// Announce the status the server persisted, not the action requested: an accept can complete the
// trade, start a review, or close an offer that expired or can no longer go through.
export function describeTradeOutcome(action: TradeActionName | 'propose', status?: string): string {
  switch (status) {
    case 'OPEN':
      return action === 'counter' ? 'Counter sent.' : 'Offer sent.';
    case 'COMPLETED':
      return action === 'approve'
        ? 'Trade approved and completed.'
        : 'Trade accepted and completed.';
    case 'PENDING_ADMIN_REVIEW':
      return 'Accepted. Waiting for commissioner review.';
    case 'PENDING_VETO_REVIEW':
      return action === 'veto'
        ? 'Veto recorded.'
        : 'Accepted. Other teams can veto it until the review period ends.';
    case 'DECLINED':
      return 'Trade declined.';
    case 'WITHDRAWN':
      return 'Trade withdrawn.';
    case 'REJECTED':
      return 'Trade rejected.';
    case 'VETOED':
      return action === 'veto' ? 'Veto recorded. The trade is vetoed.' : 'Trade vetoed.';
    case 'EXPIRED':
      return 'This offer had expired, so it was closed.';
    case 'INVALIDATED':
      return 'This trade can no longer go through, so it was closed.';
    default:
      return 'Request saved. The offers list is updating.';
  }
}

/** What happened to the last command, and whether it did what was asked. */
export interface TradeOutcome {
  message: string;
  tone: 'success' | 'deadline';
}

/** An offer the server closed instead is a warning: the trade the coach asked for did not happen. */
export function toTradeOutcome(action: TradeActionName | 'propose', status?: string): TradeOutcome {
  return {
    message: describeTradeOutcome(action, status),
    tone: status === 'EXPIRED' || status === 'INVALIDATED' ? 'deadline' : 'success',
  };
}
