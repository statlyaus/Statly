import { useState } from 'react';

import { buttonStyles } from '@/components/ui/controlStyles';
import type { LeagueTradeDto, TradeActionName } from '@/server/leagues/trades/tradeContracts';

type OfferAction = Exclude<TradeActionName, 'counter'>;

const ACTION_LABELS: Record<OfferAction, string> = {
  accept: 'Accept',
  decline: 'Decline',
  withdraw: 'Withdraw',
  approve: 'Approve',
  reject: 'Reject',
  veto: 'Veto',
};

/** Shown only on the button that was pressed, while its command runs. */
const PENDING_LABELS: Record<OfferAction, string> = {
  accept: 'Accepting trade…',
  decline: 'Declining trade…',
  withdraw: 'Withdrawing trade…',
  approve: 'Approving trade…',
  reject: 'Rejecting trade…',
  veto: 'Vetoing trade…',
};

/** The decisions a manager can make on an offer, shown in the offer's header. */
export function TradeOfferActions({
  trade,
  title,
  isPending,
  onAction,
  onCounter,
}: {
  trade: LeagueTradeDto;
  title: string;
  isPending: boolean;
  onAction: (trade: LeagueTradeDto, action: OfferAction) => void;
  onCounter: (trade: LeagueTradeDto) => void;
}): React.JSX.Element | null {
  // The pressed action, so only its button says what is happening. Cleared when pending ends.
  const [pressed, setPressed] = useState<OfferAction | null>(null);
  const [wasPending, setWasPending] = useState(isPending);
  if (wasPending !== isPending) {
    setWasPending(isPending);
    if (!isPending) setPressed(null);
  }

  if (trade.allowedActions.length === 0) return null;
  return (
    <div role="group" aria-label={`Actions for ${title}`} className="flex flex-wrap gap-2">
      {trade.allowedActions.map((action) =>
        action === 'counter' ? (
          <button
            key={action}
            type="button"
            disabled={isPending}
            onClick={() => onCounter(trade)}
            className={buttonStyles()}
          >
            Counter
          </button>
        ) : (
          <button
            key={action}
            type="button"
            disabled={isPending}
            onClick={() => {
              setPressed(action);
              onAction(trade, action);
            }}
            className={buttonStyles({
              variant: action === 'accept' || action === 'approve' ? 'primary' : 'outline',
            })}
          >
            {isPending && pressed === action ? PENDING_LABELS[action] : ACTION_LABELS[action]}
          </button>
        )
      )}
    </div>
  );
}
