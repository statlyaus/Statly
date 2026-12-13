'use client';

import Link from 'next/link';
import { AflTradeValueSummaryCard } from '@/components/draft/AflTradeValueSummaryCard';
import { DraftTeamLogo } from '@/components/draft/DraftHubState';
import { EmptyState } from '@/components/ui/EmptyState';
import { badgeStyles, buttonStyles, textLinkStyles } from '@/components/ui/controlStyles';
import {
  fallbackClubSlug,
  summarizeClubReceives,
  summarizeTrade,
  tradeTypeBadges,
  tradeTypeBadgeTone,
} from './draftTradesExplorerHelpers';
import { renderReceiveSummary } from './DraftTradesReceiveSummary';
import type { DraftTradesExplorerState } from './useDraftTradesExplorerState';

/** Desktop trade index; selecting a row opens it in the detail rail. */
export function DraftTradesDesktopList({ explorer }: { explorer: DraftTradesExplorerState }) {
  const {
    atTradeValueResponse,
    currentValueResponse,
    expandedTradeId,
    atTradeValueByTradeId,
    currentValueByTradeId,
    showPerTradeValuations,
    filteredTrades,
    clearFilters,
    openTrade,
    toggleExpanded,
    expandedDetail,
    prefetchTradeDetail,
  } = explorer;

  return (
    <section className="min-w-0 space-y-4">
      <div className="flex items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-muted-foreground">Trade index</p>
          <h3 className="text-xl font-semibold text-foreground">
            Scan the market with context preserved
          </h3>
          <p className="text-sm text-muted-foreground">
            Open a trade in the detail rail, then keep the index visible while you continue
            comparing the season.
          </p>
        </div>
        <div
          className="border border-border bg-background px-3 py-1 text-sm text-muted-foreground"
          suppressHydrationWarning
        >
          {`${filteredTrades.length} visible`}
        </div>
      </div>

      {filteredTrades.length === 0 ? (
        <EmptyState
          message="No trades match the selected filters."
          action={
            <button
              type="button"
              className={buttonStyles({ variant: 'outline', size: 'sm' })}
              onClick={clearFilters}
            >
              Clear filters
            </button>
          }
          className="border border-border bg-card"
        />
      ) : (
        <div className="space-y-3">
          {filteredTrades.map((trade) => {
            const isExpanded = expandedTradeId === trade.tradeId;
            const atTradeValue = atTradeValueByTradeId.get(trade.tradeId);
            const currentValue = currentValueByTradeId.get(trade.tradeId);
            const receives =
              trade.receivesByClub.length > 0
                ? trade.receivesByClub
                : isExpanded && expandedDetail?.trade.tradeId === trade.tradeId
                  ? summarizeClubReceives(expandedDetail)
                  : undefined;

            return (
              <article
                key={`desktop-card-${trade.tradeId}`}
                id={`desktop-trade-row-${trade.tradeId}`}
                className={`border bg-card p-4 transition duration-200 ${
                  isExpanded
                    ? 'border-foreground border-l-[6px] border-l-warning'
                    : // No hover here: only Open detail opens a trade, so the card must not light
                      // up as if it all did (Apple, Lockups: one unit).
                      'border-border'
                }`}
                onMouseEnter={() => {
                  prefetchTradeDetail(trade.tradeId);
                }}
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="border border-border bg-muted px-2.5 py-1 text-xs font-semibold text-muted-foreground">
                        Trade #{trade.seqInYear}
                      </span>
                      {tradeTypeBadges(trade).map((badge) => (
                        <span
                          key={`${trade.tradeId}-card-${badge}`}
                          className={badgeStyles({
                            tone: tradeTypeBadgeTone(badge),
                            size: 'sm',
                          })}
                        >
                          {badge}
                        </span>
                      ))}
                    </div>
                    <h4 className="text-lg font-semibold leading-tight text-foreground">
                      {trade.title}
                    </h4>
                    <p className="text-sm text-muted-foreground">{summarizeTrade(trade)}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      className={buttonStyles({
                        variant: isExpanded ? 'primary' : 'outline',
                        size: 'sm',
                      })}
                      aria-pressed={isExpanded}
                      aria-controls={isExpanded ? `trade-panel-${trade.tradeId}` : undefined}
                      aria-label={`${isExpanded ? 'Close details for' : 'Open details for'} ${trade.title}`}
                      onClick={() =>
                        isExpanded ? toggleExpanded(trade.tradeId) : openTrade(trade.tradeId)
                      }
                      data-no-row-toggle
                    >
                      {isExpanded ? 'Close' : 'Open detail'}
                    </button>
                  </div>
                </div>

                {showPerTradeValuations && (atTradeValue || currentValue) ? (
                  <div className="mt-4 grid gap-3 xl:grid-cols-2">
                    {atTradeValue ? (
                      <AflTradeValueSummaryCard
                        valuation={atTradeValue}
                        calculationAsOf={atTradeValueResponse?.consistency.calculationAsOf ?? null}
                      />
                    ) : null}
                    {currentValue ? (
                      <AflTradeValueSummaryCard
                        valuation={currentValue}
                        calculationAsOf={currentValueResponse?.consistency.calculationAsOf ?? null}
                      />
                    ) : null}
                  </div>
                ) : null}

                <div className="mt-3 flex flex-wrap gap-1.5">
                  {trade.clubNames.map((clubName, index) => {
                    const clubSlug = trade.clubSlugs[index] ?? fallbackClubSlug(clubName);
                    return (
                      <span
                        key={`desktop-card-${trade.tradeId}-${clubName}`}
                        className="inline-flex items-center gap-1.5 border border-border bg-muted px-2.5 py-1 text-xs text-muted-foreground"
                      >
                        <DraftTeamLogo team={clubName} size={14} withCircle />
                        <Link href={`/draft/clubs/${clubSlug}`} className={textLinkStyles}>
                          {clubName}
                        </Link>
                      </span>
                    );
                  })}
                </div>

                <div className="mt-4 grid gap-4 border-t border-border pt-3 md:grid-cols-[minmax(0,1fr)_auto] md:items-start">
                  <div>
                    <p className="text-xs font-semibold text-muted-foreground">Receive snapshot</p>
                    <div className="mt-2 space-y-1.5">
                      {renderReceiveSummary(receives, `desktop-receives-${trade.tradeId}`)}
                    </div>
                  </div>
                  <dl className="grid grid-cols-2 gap-4 border-t border-border pt-3 md:border-l md:border-t-0 md:pl-4 md:pt-0">
                    <div>
                      <dt className="text-xs text-muted-foreground">Parties</dt>
                      <dd className="text-lg font-semibold tabular-nums text-foreground">
                        {trade.partyCount}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">Assets</dt>
                      <dd className="text-lg font-semibold tabular-nums text-foreground">
                        {trade.assetCount}
                      </dd>
                    </div>
                  </dl>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
