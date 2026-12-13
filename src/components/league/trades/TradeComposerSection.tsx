import type { LeagueTradeCentreSnapshot } from '@/server/leagues/trades/tradeContracts';

import { buttonStyles } from '@/components/ui/controlStyles';

import { TradeComposer } from './TradeComposer';
import type { TradeCentreState } from './useTradeCentre';

/** New trade or counteroffer composer, with Back to offers. */
export function TradeComposerSection({
  centre,
  snapshot,
  leagueId,
  requestedPlayerId,
  ownerMemberId,
}: {
  centre: TradeCentreState;
  snapshot: LeagueTradeCentreSnapshot;
  leagueId: string;
  requestedPlayerId?: string | null;
  ownerMemberId?: string | null;
}) {
  const {
    counterTrade,
    isComposerSubmitting,
    composerError,
    submitComposer,
    cancelCounter,
    composerHeadingRef,
    showOffers,
  } = centre;
  const counterPartnerId = counterTrade
    ? counterTrade.memberOne.memberId === snapshot.viewerMemberId
      ? counterTrade.memberTwo.memberId
      : counterTrade.memberOne.memberId
    : null;

  return (
    <section aria-labelledby="trade-composer-heading" className="space-y-4">
      <TradeComposer
        key={counterTrade?.id ?? 'proposal'}
        leagueId={leagueId}
        teams={snapshot.teams}
        rules={snapshot.rules}
        playerStats={snapshot.playerStats}
        initialPartnerMemberId={ownerMemberId}
        initialPlayerId={counterTrade ? null : requestedPlayerId}
        counterPartnerMemberId={counterPartnerId}
        isSubmitting={isComposerSubmitting}
        error={composerError}
        onSubmit={submitComposer}
        onCancelCounter={counterTrade ? cancelCounter : undefined}
        heading={
          <h3
            id="trade-composer-heading"
            ref={composerHeadingRef}
            tabIndex={-1}
            className="text-lg font-bold text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {counterTrade ? 'Counteroffer' : 'New trade'}
          </h3>
        }
        headerAction={
          <button
            type="button"
            onClick={showOffers}
            className={buttonStyles({ className: 'shrink-0' })}
          >
            Back to offers
          </button>
        }
      />
    </section>
  );
}
