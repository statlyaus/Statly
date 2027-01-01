import { TRADE_VIEWS } from '@/lib/trades/tradeViews';
import type { LeagueTradeCentreSnapshot } from '@/server/leagues/trades/tradeContracts';

import { alertStyles, buttonStyles, focusInset, focusOutline } from '@/components/ui/controlStyles';
import { EmptyState } from '@/components/ui/EmptyState';

import { TradeCards } from './TradeCards';
import { VIEW_LABELS } from './tradeCentreCommands';
import type { TradeCentreState } from './useTradeCentre';

/** Offers heading, view tabs with counts, errors, the trade cards and the next page button. */
export function TradeOffersSection({
  centre,
  snapshot,
  leagueId,
}: {
  centre: TradeCentreState;
  snapshot: LeagueTradeCentreSnapshot;
  leagueId: string;
}): React.JSX.Element {
  const {
    offersHeadingRef,
    isNavigating,
    hasPreviousPage,
    navigateToView,
    navigateToPreviousPage,
    mutationError,
    outcome,
    pendingTradeId,
    handleAction,
    startCounter,
  } = centre;
  const { focusedTradeId } = snapshot;
  const focusedTradeGone = Boolean(focusedTradeId) && snapshot.trades.length === 0;
  const showAll = (
    <button
      type="button"
      disabled={isNavigating}
      onClick={() => navigateToView(snapshot.activeView)}
      className={buttonStyles({ variant: 'outline' })}
    >
      Show all trades
    </button>
  );

  return (
    <section aria-labelledby="trade-offers-heading" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-1 border-b border-border">
        <h3
          id="trade-offers-heading"
          ref={offersHeadingRef}
          tabIndex={-1}
          className={`heading-card rounded-cut pb-2.5 text-foreground ${focusOutline}`}
        >
          Offers
        </h3>
        <nav
          aria-label="Trade offer views"
          className="-mb-px max-w-full overflow-x-auto max-md:w-full"
        >
          <div className="flex max-md:min-w-max max-md:justify-between">
            {TRADE_VIEWS.map((view) => {
              // One trade from a link is shown apart from the views, so none of them is open.
              const isActive = !focusedTradeId && snapshot.activeView === view;
              const count = snapshot.counts[view];
              return (
                <button
                  key={view}
                  type="button"
                  aria-current={isActive ? 'page' : undefined}
                  disabled={isNavigating}
                  onClick={() => navigateToView(view)}
                  className={`inline-flex h-11 items-center gap-2 whitespace-nowrap border-b-2 px-3 text-sm max-md:gap-1 max-md:px-0.5 max-md:border-b-[3px] font-semibold transition-colors ${focusInset} disabled:cursor-wait disabled:opacity-60 ${
                    isActive
                      ? 'border-product-ring text-foreground'
                      : 'border-transparent text-muted-foreground hover:border-muted-foreground hover:text-foreground'
                  }`}
                >
                  {VIEW_LABELS[view]}
                  <span
                    className={`min-w-5 px-1.5 text-center text-xs font-bold leading-5 tabular-nums ${
                      count > 0
                        ? 'bg-product-accent text-product-accent-foreground'
                        : 'text-muted-foreground'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>
      </div>

      {mutationError && (
        <p
          role="alert"
          className={alertStyles({ tone: 'deadline', className: 'p-3 text-sm font-semibold' })}
        >
          {mutationError}
        </p>
      )}
      <p aria-live="polite" className="sr-only">
        {isNavigating ? 'Loading offers.' : ''}
      </p>
      {/* Always mounted, so a screen reader hears the message that arrives in it. */}
      <div role="status">
        {outcome && !focusedTradeGone ? (
          <p
            className={alertStyles({
              tone: outcome.tone,
              className: 'p-3 text-sm font-semibold',
            })}
          >
            {outcome.message}
          </p>
        ) : null}
      </div>
      {focusedTradeId && snapshot.trades.length > 0 ? showAll : null}
      <div aria-busy={isNavigating} className={isNavigating ? 'opacity-60' : undefined}>
        {focusedTradeGone ? (
          <EmptyState
            message={
              outcome?.message ??
              'This trade is not in your lists. It may be settled, or between two other teams.'
            }
            action={showAll}
            className="border border-border bg-card"
          />
        ) : (
          <TradeCards
            key={focusedTradeId ?? 'view'}
            trades={snapshot.trades}
            teams={snapshot.teams}
            playerStats={snapshot.playerStats}
            rules={snapshot.rules}
            leagueId={leagueId}
            pendingTradeId={pendingTradeId}
            onAction={(trade, action) => void handleAction(trade, action)}
            onCounter={startCounter}
          />
        )}
      </div>
      {(hasPreviousPage || snapshot.nextCursor) && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {hasPreviousPage && (
            <button
              type="button"
              disabled={isNavigating}
              onClick={() => navigateToPreviousPage(snapshot.activeView)}
              className={buttonStyles({ variant: 'outline' })}
            >
              Previous page
            </button>
          )}
          {snapshot.nextCursor && (
            <button
              type="button"
              disabled={isNavigating}
              onClick={() =>
                navigateToView(snapshot.activeView, snapshot.nextCursor ?? undefined, {
                  direction: 'next',
                })
              }
              className={buttonStyles()}
            >
              Next page
            </button>
          )}
        </div>
      )}
    </section>
  );
}
