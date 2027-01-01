import type { LeagueTradeCentreSnapshot } from '@/server/leagues/trades/tradeContracts';

import { buttonStyles, focusOutline } from '@/components/ui/controlStyles';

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
}): React.JSX.Element {
  const {
    counterTrade,
    isComposerSubmitting,
    composerError,
    submitComposer,
    cancelCounter,
    composerHeadingRef,
    composerLinkUsed,
    showOffers,
  } = centre;
  const counterPartnerId = counterTrade
    ? counterTrade.memberOne.memberId === snapshot.viewerMemberId
      ? counterTrade.memberTwo.memberId
      : counterTrade.memberOne.memberId
    : null;
  const counterSendingPlayerIds = counterTrade
    ? counterTrade.currentOffer.players
        .filter((player) => player.fromMemberId === snapshot.viewerMemberId)
        .map((player) => player.id)
    : undefined;
  const counterReceivingPlayerIds = counterTrade
    ? counterTrade.currentOffer.players
        .filter((player) => player.toMemberId === snapshot.viewerMemberId)
        .map((player) => player.id)
    : undefined;

  return (
    <section aria-labelledby="trade-composer-heading" className="space-y-4">
      <TradeComposer
        key={counterTrade?.id ?? 'proposal'}
        leagueId={leagueId}
        teams={snapshot.teams}
        rules={snapshot.rules}
        playerStats={snapshot.playerStats}
        rosterCapacity={snapshot.rosterCapacity}
        initialPartnerMemberId={composerLinkUsed ? null : ownerMemberId}
        initialPlayerId={counterTrade || composerLinkUsed ? null : requestedPlayerId}
        counterPartnerMemberId={counterPartnerId}
        counterSendingPlayerIds={counterSendingPlayerIds}
        counterReceivingPlayerIds={counterReceivingPlayerIds}
        isSubmitting={isComposerSubmitting}
        error={composerError}
        onSubmit={submitComposer}
        onCancelCounter={counterTrade ? cancelCounter : undefined}
        heading={
          <h3
            id="trade-composer-heading"
            ref={composerHeadingRef}
            tabIndex={-1}
            className={`heading-card rounded-cut text-foreground ${focusOutline}`}
          >
            {counterTrade ? 'Counteroffer' : 'New trade'}
          </h3>
        }
        headerAction={
          counterTrade ? undefined : (
            <button
              type="button"
              onClick={showOffers}
              className={buttonStyles({ className: 'shrink-0' })}
            >
              Back to offers
            </button>
          )
        }
      />
    </section>
  );
}
