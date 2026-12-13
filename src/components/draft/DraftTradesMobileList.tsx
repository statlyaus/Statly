'use client';

import Link from 'next/link';
import { AflTradeValueSummaryCard } from '@/components/draft/AflTradeValueSummaryCard';
import { DraftTeamLogo } from '@/components/draft/DraftHubState';
import { DraftTradeDetail } from './DraftTradeDetail';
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

/** Stacked trade cards with inline detail, shown below the lg breakpoint. */
export function DraftTradesMobileList({ explorer }: { explorer: DraftTradesExplorerState }) {
  const {
    atTradeValueResponse,
    currentValueResponse,
    activeTradeId,
    setActiveTradeId,
    expandedTradeId,
    atTradeValueByTradeId,
    currentValueByTradeId,
    showPerTradeValuations,
    filteredTrades,
    toggleExpanded,
    expandedDetail,
    detailError,
    loadingTradeId,
    prefetchTradeDetail,
  } = explorer;

  return (
    <div className="space-y-3 lg:hidden">
      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-muted-foreground">Mobile trade index</p>
          <h3 className="text-lg font-semibold text-foreground">Browse and expand in place</h3>
        </div>
        <div className="border border-border bg-background px-3 py-1 text-xs text-muted-foreground">
          {`${filteredTrades.length} visible`}
        </div>
      </div>
      {filteredTrades.map((trade) => {
        const isExpanded = expandedTradeId === trade.tradeId;
        const isLoadingDetail = isExpanded && loadingTradeId === trade.tradeId;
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
            key={`mobile-${trade.tradeId}`}
            id={`mobile-trade-row-${trade.tradeId}`}
            className={`border border-border bg-background p-3 transition motion-safe:duration-200 ${
              isExpanded ? 'ring-1 ring-primary/30' : ''
            } ${activeTradeId === trade.tradeId ? 'border-primary/50' : ''}`}
            onMouseEnter={() => setActiveTradeId(trade.tradeId)}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-semibold leading-tight">{trade.title}</h3>
                  <span className={badgeStyles({ tone: 'muted', size: 'xs' })}>
                    #{trade.seqInYear}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">{summarizeTrade(trade)}</p>
                <div className="flex flex-wrap gap-1">
                  {tradeTypeBadges(trade).map((badge) => (
                    <span
                      key={`${trade.tradeId}-${badge}`}
                      className={badgeStyles({ tone: tradeTypeBadgeTone(badge), size: 'xs' })}
                    >
                      {badge}
                    </span>
                  ))}
                </div>
              </div>
              <button
                type="button"
                className={buttonStyles({
                  variant: isExpanded ? 'primary' : 'ghost',
                  size: 'xs',
                })}
                onClick={() => toggleExpanded(trade.tradeId)}
                onMouseEnter={() => prefetchTradeDetail(trade.tradeId)}
                onFocus={() => prefetchTradeDetail(trade.tradeId)}
                aria-expanded={isExpanded}
                aria-controls={`mobile-trade-panel-${trade.tradeId}`}
                data-no-row-toggle
              >
                <span className="text-xs font-semibold">
                  {isLoadingDetail
                    ? 'Loading details'
                    : isExpanded
                      ? 'Hide details'
                      : 'Show details'}
                  <span className="sr-only">: {trade.title}</span>
                </span>
                <span
                  aria-hidden="true"
                  className={`text-xs leading-none transition-transform motion-safe:duration-200 ${
                    isExpanded ? 'rotate-180' : ''
                  }`}
                >
                  v
                </span>
              </button>
            </div>
            {showPerTradeValuations && (atTradeValue || currentValue) ? (
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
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
            <div className="mt-2 space-y-1 border border-border bg-muted/35 p-2">
              {renderReceiveSummary(receives, `mobile-receives-${trade.tradeId}`)}
            </div>

            <div className="mt-2 flex flex-wrap gap-1.5">
              {trade.clubNames.map((clubName, index) => {
                const clubSlug = trade.clubSlugs[index] ?? fallbackClubSlug(clubName);
                return (
                  <span
                    key={`mobile-${trade.tradeId}-${clubName}`}
                    className="inline-flex items-center gap-1 border border-border bg-background px-2 py-1 text-xs"
                  >
                    <DraftTeamLogo team={clubName} size={12} withCircle />
                    <Link href={`/draft/clubs/${clubSlug}`} className={textLinkStyles}>
                      {clubName}
                    </Link>
                  </span>
                );
              })}
            </div>

            {isExpanded && (
              <section id={`mobile-trade-panel-${trade.tradeId}`} className="mt-3">
                {isLoadingDetail && (
                  <div
                    className="space-y-2"
                    role="status"
                    aria-live="polite"
                    aria-label="Loading trade details"
                  >
                    <div className="h-4 w-1/3 animate-pulse bg-border" />
                    <div className="h-4 w-2/3 animate-pulse bg-border" />
                    <div className="h-24 animate-pulse bg-border" />
                  </div>
                )}
                {!isLoadingDetail && detailError && (
                  <p className="text-sm text-destructive-text" role="alert">
                    Could not load trade details: {detailError}
                  </p>
                )}
                {!isLoadingDetail && !detailError && expandedDetail?.trade && (
                  <div className="border border-border bg-muted/30 p-2 motion-safe:transition-all motion-safe:duration-200 motion-reduce:transition-none">
                    <DraftTradeDetail
                      detail={expandedDetail}
                      showOpenFullPageLink
                      mode="inline"
                      statlyValues={
                        atTradeValue && currentValue
                          ? { atTrade: atTradeValue, current: currentValue }
                          : null
                      }
                    />
                  </div>
                )}
              </section>
            )}
          </article>
        );
      })}
      {filteredTrades.length === 0 && (
        <div className="border border-border py-10 text-center text-sm text-muted-foreground">
          No trades match the selected filters.
        </div>
      )}
    </div>
  );
}
