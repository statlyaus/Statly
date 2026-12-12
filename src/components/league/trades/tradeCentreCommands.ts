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
