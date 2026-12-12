import type { LeagueTradeCentreSnapshot } from '@/server/leagues/trades/tradeContracts';

import {
  getTradeDeadlineSummary,
  getTradeOfferExpirySummary,
  getTradeReviewSummary,
} from './tradeRulePresentation';

/** One line of the league's trade rules under the Trades heading. */
export function TradeRuleSummary({
  rules,
}: {
  rules: LeagueTradeCentreSnapshot['rules'];
}): React.JSX.Element {
  const items = [
    { label: 'Review', value: getTradeReviewSummary(rules) },
    {
      label: 'Trade limit',
      value: rules.limit > 0 ? `${rules.limit} trades per team` : 'No trade limit',
    },
    { label: 'Deadline', value: getTradeDeadlineSummary(rules.deadline) },
    { label: 'Offer expiry', value: getTradeOfferExpirySummary(rules.offerExpiryHours) },
  ];
  return (
    <dl className="mt-1 text-sm leading-6 text-muted-foreground">
      {items.map((item, index) => (
        <div key={item.label} className="inline">
          <dt className="sr-only">{item.label}</dt>
          <dd className="inline whitespace-nowrap">{item.value}</dd>
          {index < items.length - 1 ? (
            <>
              <span aria-hidden="true" className="pl-2 pr-1">
                ·
              </span>{' '}
            </>
          ) : null}
        </div>
      ))}
    </dl>
  );
}
