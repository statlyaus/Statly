import { useEffect, useState } from 'react';

import {
  detailCache,
  detailRequestCache,
  requestTradeDetail,
  type DraftTradeDetailData,
} from './draftTradesExplorerHelpers';

/** Loads, caches and prefetches the detail of the trade open in the URL. */
export function useTradeDetailLoader(expandedTradeId: string) {
  const [expandedDetail, setExpandedDetail] = useState<DraftTradeDetailData | null>(
    expandedTradeId ? (detailCache.get(expandedTradeId) ?? null) : null
  );
  const [detailError, setDetailError] = useState<string | null>(null);
  const [loadingTradeId, setLoadingTradeId] = useState<string | null>(null);

  useEffect(() => {
    let isActive = true;
    if (!expandedTradeId) {
      setExpandedDetail(null);
      setDetailError(null);
      setLoadingTradeId(null);
      return;
    }

    const cached = detailCache.get(expandedTradeId);
    if (cached) {
      setExpandedDetail(cached);
      setDetailError(null);
      setLoadingTradeId(null);
      return;
    }

    async function loadDetail() {
      try {
        setLoadingTradeId(expandedTradeId);
        setDetailError(null);
        const detail = await requestTradeDetail(expandedTradeId);
        if (isActive) {
          setExpandedDetail(detail);
        }
      } catch (error) {
        if (isActive) {
          setExpandedDetail(null);
          setDetailError(error instanceof Error ? error.message : 'Failed to load trade');
        }
      } finally {
        if (isActive) {
          setLoadingTradeId((current) => (current === expandedTradeId ? null : current));
        }
      }
    }

    void loadDetail();
    return () => {
      isActive = false;
    };
  }, [expandedTradeId]);

  function prefetchTradeDetail(tradeId: string) {
    if (detailCache.has(tradeId) || detailRequestCache.has(tradeId)) {
      return;
    }
    void requestTradeDetail(tradeId).catch(() => {
      // Prefetch is best-effort; errors are handled on explicit expand.
    });
  }

  return { expandedDetail, detailError, loadingTradeId, prefetchTradeDetail };
}
