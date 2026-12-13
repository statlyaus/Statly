'use client';

import { useEffect, useRef } from 'react';

import { DraftTradeDetail } from './DraftTradeDetail';
import { buttonStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';
import type { DraftTradesExplorerState } from './useDraftTradesExplorerState';

/** Desktop detail rail for the selected trade, with previous and next navigation. */
export function DraftTradesDetailRail({ explorer }: { explorer: DraftTradesExplorerState }) {
  const {
    year,
    filteredTrades,
    railNav,
    selectedTrade,
    selectedStatlyValues,
    openTrade,
    toggleExpanded,
    expandedDetail,
    detailError,
    loadingTradeId,
    railBodyRef,
  } = explorer;
  const asideRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const aside = asideRef.current;
    if (!aside || !selectedTrade) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      const returnId = selectedTrade.tradeId;
      toggleExpanded(returnId);
      window.requestAnimationFrame(() => {
        document
          .querySelector<HTMLButtonElement>(
            `#desktop-trade-row-${returnId} button[data-no-row-toggle]`
          )
          ?.focus();
      });
    };
    aside.addEventListener('keydown', onKeyDown);
    return () => aside.removeEventListener('keydown', onKeyDown);
  }, [selectedTrade, toggleExpanded]);

  return (
    <aside
      ref={asideRef}
      className="min-w-0 lg:sticky lg:top-4 lg:z-10 lg:flex lg:max-h-[calc(100dvh-2rem)] lg:flex-col lg:overflow-hidden lg:self-start"
      aria-label="Trade detail panel"
    >
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden border border-border bg-card">
        {!selectedTrade ? (
          <div className="p-4 md:p-5">
            <div className="border-b border-border pb-4">
              <p className="text-xs font-semibold text-muted-foreground">Detail rail</p>
              <h3 className="mt-1 text-lg font-semibold text-foreground">
                Open a trade to load the full breakdown
              </h3>
              <p className="mt-2 text-sm text-muted-foreground">
                This panel stays pinned while you move through the trade index, so you can keep the
                detail view loaded and compare nearby deals without resetting your place.
              </p>
            </div>
            <div className="space-y-4 pt-5">
              <p className="text-sm text-muted-foreground">
                After you open a trade, use Prev / Next in the rail header to step through the
                filtered list without returning to the index.
              </p>
              <dl className="divide-y divide-border border-t border-border">
                <div className="py-3">
                  <dt className="text-xs font-semibold text-foreground">Filter fast</dt>
                  <dd className="mt-1 text-xs text-muted-foreground">
                    Use season, club, type, and search together.
                  </dd>
                </div>
                <div className="py-3">
                  <dt className="text-xs font-semibold text-foreground">Scroll inside the rail</dt>
                  <dd className="mt-1 text-xs text-muted-foreground">
                    Long trades scroll inside this panel so the list stays in view.
                  </dd>
                </div>
                <div className="py-3">
                  <dt className="text-xs font-semibold text-foreground">Deep dive</dt>
                  <dd className="mt-1 text-xs text-muted-foreground">
                    Open the full page or export CSV from the loaded detail.
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        ) : (
          <>
            <div
              id="trade-detail-heading"
              tabIndex={-1}
              className="shrink-0 border-b border-border px-4 pb-3 pt-4 outline-none md:px-5 md:pt-5"
            >
              <div className="flex flex-col gap-2">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-muted-foreground">Trade detail</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Trade #{selectedTrade.seqInYear} · {year}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
                    {/* A joined pair: the outer ends keep the hand cut, the inner edges are
                        square and share one edge, and neither half tilts. */}
                    <div className="inline-flex">
                      <button
                        type="button"
                        className={cn(
                          buttonStyles({ variant: 'outline', size: 'xs' }),
                          'first:rounded-r-none last:-ml-0.5 last:rounded-l-none rotate-0! scale-100! focus-visible:z-10'
                        )}
                        disabled={!railNav.prev}
                        onClick={() => railNav.prev && openTrade(railNav.prev.tradeId)}
                        aria-label="Previous trade in list"
                      >
                        Prev
                      </button>
                      <button
                        type="button"
                        className={cn(
                          buttonStyles({ variant: 'outline', size: 'xs' }),
                          'first:rounded-r-none last:-ml-0.5 last:rounded-l-none rotate-0! scale-100! focus-visible:z-10'
                        )}
                        disabled={!railNav.next}
                        onClick={() => railNav.next && openTrade(railNav.next.tradeId)}
                        aria-label="Next trade in list"
                      >
                        Next
                      </button>
                    </div>
                    {railNav.index >= 0 ? (
                      <span
                        className="text-xs tabular-nums text-muted-foreground"
                        aria-live="polite"
                      >
                        {railNav.index + 1} / {filteredTrades.length}
                      </span>
                    ) : null}
                    <button
                      type="button"
                      className={buttonStyles({ variant: 'ghost', size: 'xs' })}
                      onClick={() => toggleExpanded(selectedTrade.tradeId)}
                    >
                      Close
                    </button>
                  </div>
                </div>
                {loadingTradeId === selectedTrade.tradeId ? (
                  <>
                    <h3 className="line-clamp-3 text-base font-semibold leading-snug text-foreground">
                      {selectedTrade.title}
                    </h3>
                    <p className="text-xs text-muted-foreground">Loading full breakdown…</p>
                  </>
                ) : null}
                {!loadingTradeId && detailError ? (
                  <h3 className="line-clamp-3 text-base font-semibold leading-snug text-foreground">
                    {selectedTrade.title}
                  </h3>
                ) : null}
              </div>
            </div>
            <div
              ref={railBodyRef}
              id={`trade-panel-${selectedTrade.tradeId}`}
              className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4 pt-3 md:px-5 [scrollbar-gutter:stable]"
            >
              {loadingTradeId === selectedTrade.tradeId ? (
                <div
                  className="space-y-2 border border-border bg-background p-4"
                  role="status"
                  aria-live="polite"
                  aria-label="Loading trade details"
                >
                  <div className="h-4 w-1/3 animate-pulse bg-border" />
                  <div className="h-4 w-2/3 animate-pulse bg-border" />
                  <div className="h-40 animate-pulse bg-border" />
                </div>
              ) : null}

              {loadingTradeId !== selectedTrade.tradeId && detailError ? (
                <div
                  className="border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive-text"
                  role="alert"
                >
                  Could not load trade details: {detailError}
                </div>
              ) : null}

              {loadingTradeId !== selectedTrade.tradeId &&
              !detailError &&
              expandedDetail?.trade.tradeId === selectedTrade.tradeId ? (
                <DraftTradeDetail
                  detail={expandedDetail}
                  showOpenFullPageLink
                  mode="inline"
                  statlyValues={selectedStatlyValues}
                />
              ) : null}
            </div>
          </>
        )}
      </div>
    </aside>
  );
}
