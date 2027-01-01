'use client';

import type { LeagueTradeCentreSnapshot } from '@/server/leagues/trades/tradeContracts';

import { alertStyles, buttonStyles } from '@/components/ui/controlStyles';

import { TradeComposerSection } from './TradeComposerSection';
import { TradeOffersSection } from './TradeOffersSection';
import { TradeRuleSummary } from './TradeRuleSummary';
import { formatTradeDateTime } from './tradeDateFormatting';
import { useTradeCentre } from './useTradeCentre';

interface LeagueTradeCentrePanelProps {
  leagueId: string;
  currentUserId?: string;
  initialSnapshot: LeagueTradeCentreSnapshot | null;
  initialError?: string | null;
  requestedPlayerId?: string | null;
  ownerMemberId?: string | null;
}

export function LeagueTradeCentrePanel({
  leagueId,
  currentUserId,
  initialSnapshot,
  initialError,
  requestedPlayerId,
  ownerMemberId,
}: LeagueTradeCentrePanelProps): React.JSX.Element {
  const snapshot = initialSnapshot;
  const centre = useTradeCentre({
    leagueId,
    currentUserId,
    snapshot,
    requestedPlayerId,
    ownerMemberId,
  });
  const { router, workspaceMode, confirmDialog, openComposer } = centre;

  if (!snapshot) {
    return (
      <section aria-labelledby="trade-centre-heading" className="text-foreground">
        <div className="space-y-4">
          <div>
            <h2 id="trade-centre-heading" className="heading-section">
              Trades
            </h2>
          </div>
          <div role="alert" className={alertStyles({ tone: 'deadline', className: 'p-4' })}>
            <p className="text-sm font-semibold text-foreground">
              {initialError ?? "Trades can't load right now."}
            </p>
            <button
              type="button"
              onClick={() => router.refresh()}
              className={buttonStyles({ className: 'mt-3' })}
            >
              Try again
            </button>
          </div>
        </div>
      </section>
    );
  }

  const { deadline } = snapshot.rules;
  const closedReason =
    snapshot.closedReason ??
    (snapshot.deadlinePassed && deadline
      ? `The trade deadline was ${formatTradeDateTime(deadline)}. No new trades can be made this season.`
      : null);
  const composing = workspaceMode === 'compose' && !snapshot.deadlinePassed;

  return (
    <section aria-labelledby="trade-centre-heading" className="text-foreground">
      <div className="space-y-5">
        {confirmDialog}
        <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <h2 id="trade-centre-heading" className="heading-section text-foreground">
              Trades
            </h2>
            <TradeRuleSummary rules={snapshot.rules} />
          </div>
          {!composing && !closedReason && (
            <button
              type="button"
              onClick={openComposer}
              className={buttonStyles({ variant: 'primary' })}
            >
              Propose trade
            </button>
          )}
        </header>

        {closedReason ? (
          <p role="status" className={alertStyles({ tone: 'deadline', className: 'p-4 text-sm' })}>
            {closedReason}
          </p>
        ) : null}

        {composing ? (
          <TradeComposerSection
            centre={centre}
            snapshot={snapshot}
            leagueId={leagueId}
            requestedPlayerId={requestedPlayerId}
            ownerMemberId={ownerMemberId}
          />
        ) : (
          <TradeOffersSection centre={centre} snapshot={snapshot} leagueId={leagueId} />
        )}
      </div>
    </section>
  );
}
